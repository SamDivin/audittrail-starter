import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { openDatabase, type Database, type Tx } from "./database.js";
import { bootstrapDatabase, USERS, safeRole } from "./bootstrap.js";
import { runtime, fail, type Route, type Context } from "./runtime.js";
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  Kind = z.enum(["settings", "access_policies"]),
  Value = z
    .record(z.string(), z.unknown())
    .refine(
      (v) => JSON.stringify(v).length <= 8192,
      "Value is limited to 8 KiB",
    ),
  Operation = z
    .object({
      kind: Kind,
      id: z.string().min(1).max(100),
      value: Value,
      expectedVersion: z.number().int().positive(),
    })
    .strict();
export async function createService(injected?: Database) {
  let owner: Database | null = null,
    db: Database,
    portable = false;
  if (injected || !process.env.DATABASE_URL) {
    portable = true;
    owner = injected ?? (await openDatabase());
    await owner.exec(
      "DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='audit_preview_app') THEN CREATE ROLE audit_preview_app NOLOGIN; END IF; END $$;",
    );
    await bootstrapDatabase(owner, "audit_preview_app");
    const delegate = owner;
    const restricted = <T>(fn: (tx: Tx) => Promise<T>) =>
      delegate.transaction(async (tx) => {
        await tx.exec("SET LOCAL ROLE " + safeRole("audit_preview_app"));
        return fn(tx);
      });
    db = {
      query: (sql, params) => restricted((tx) => tx.query(sql, params)),
      exec: (sql) => restricted((tx) => tx.exec(sql)),
      transaction: restricted,
      close: async () => {},
    };
  } else {
    db = await openDatabase();
  }
  const capabilities = async () => {
    const q = await db.query<any>(
      "SELECT current_user AS role,session_user AS login,has_table_privilege(current_user,'audit_entries','UPDATE') AS can_update,has_table_privilege(current_user,'audit_entries','DELETE') AS can_delete,has_table_privilege(current_user,'audit_entries','INSERT') AS can_insert,has_table_privilege(current_user,'audit_entries','TRUNCATE') AS can_truncate,has_schema_privilege(current_user,'public','CREATE') AS can_create,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser,(SELECT rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname=current_user) AS privileged_role,pg_has_role(current_user,(SELECT tableowner FROM pg_tables WHERE schemaname='public' AND tablename='audit_entries'),'MEMBER') AS owner_membership,has_parameter_privilege(current_user,'session_replication_role','SET') AS can_disable_audit",
    );
    return {
      ...q.rows[0],
      mode: portable
        ? "PGlite · SET LOCAL ROLE preview"
        : "PostgreSQL · restricted login",
    };
  };
  const permissions = await capabilities();
  if (
    permissions.can_update ||
    permissions.can_delete ||
    permissions.can_insert ||
    permissions.can_truncate ||
    permissions.can_create ||
    permissions.superuser ||
    permissions.privileged_role ||
    permissions.owner_membership ||
    permissions.can_disable_audit
  ) {
    await db.close();
    if (owner) await owner.close();
    throw Error(
      "AUDIT_APP_ROLE_IS_NOT_RESTRICTED: migrate with an owner, run with a non-owner application login",
    );
  }
  async function context(tx: Tx, c: Context) {
    const cid = String(c.res.getHeader("X-Correlation-Id"));
    await tx.query(
      "SELECT set_config('app.actor_id',$1,true),set_config('app.correlation_id',$2,true),set_config('app.ip',$3,true),set_config('app.user_agent',$4,true)",
      [
        c.user.id,
        cid,
        c.req.ip ?? "unknown",
        String(c.req.headers["user-agent"] ?? "").slice(0, 256),
      ],
    );
    return cid;
  }
  async function events(query: unknown) {
    const q = z
      .object({
        before: z
          .string()
          .regex(/^\d{1,18}$/)
          .optional(),
        actor: z.string().max(100).optional(),
        entity: z.string().max(100).optional(),
      })
      .strict()
      .parse(query);
    return (
      await db.query(
        "SELECT * FROM audit_entries WHERE ($1::bigint IS NULL OR seq<$1::bigint) AND ($2::text IS NULL OR actor_id=$2) AND ($3::text IS NULL OR entity_id=$3) ORDER BY seq DESC LIMIT 40",
        [q.before ?? null, q.actor ?? null, q.entity ?? null],
      )
    ).rows;
  }
  const routes: Route[] = [
    {
      method: "GET",
      path: "workspace",
      handle: async () => ({
        settings: (await db.query("SELECT * FROM settings ORDER BY id")).rows,
        policies: (await db.query("SELECT * FROM access_policies ORDER BY id"))
          .rows,
        events: await events({}),
        security: await capabilities(),
      }),
    },
    {
      method: "GET",
      path: "events",
      handle: async ({ req }) => ({ events: await events(req.query) }),
    },
    {
      method: "POST",
      path: "changesets",
      roles: ["ADMIN", "EDITOR"],
      handle: async (c) => {
        const d = z
          .object({ operations: z.array(Operation).min(1).max(8) })
          .strict()
          .parse(c.req.body);
        if (
          new Set(d.operations.map((v) => v.kind + ":" + v.id)).size !==
          d.operations.length
        )
          fail(400, "DUPLICATE_OPERATION");
        if (
          c.user.role !== "ADMIN" &&
          d.operations.some((o) => o.kind === "access_policies")
        )
          fail(403, "ADMIN_POLICY_ACCESS_REQUIRED");
        d.operations.sort((a, b) =>
          (a.kind + a.id).localeCompare(b.kind + b.id),
        );
        return db.transaction(async (tx) => {
          const correlationId = await context(tx, c);
          for (const op of d.operations) {
            const q = await tx.query(
              `UPDATE ${op.kind} SET value=$1,version=version+1,updated_at=clock_timestamp() WHERE id=$2 AND version=$3 RETURNING id`,
              [JSON.stringify(op.value), op.id, op.expectedVersion],
            );
            if (!q.rows.length)
              fail(409, "VERSION_CONFLICT_CHANGESET_ROLLED_BACK");
          }
          return { correlationId, updated: d.operations.length };
        });
      },
    },
    {
      method: "POST",
      path: "records",
      roles: ["ADMIN"],
      handle: async (c) => {
        const d = z
          .object({
            kind: Kind,
            id: z.string().regex(/^[a-z][a-z0-9_.-]{2,79}$/),
            label: z.string().trim().min(3).max(120),
            value: Value,
          })
          .strict()
          .parse(c.req.body);
        return db.transaction(async (tx) => {
          const correlationId = await context(tx, c);
          await tx.query(
            `INSERT INTO ${d.kind}(id,label,value) VALUES($1,$2,$3)`,
            [d.id, d.label, JSON.stringify(d.value)],
          );
          return { id: d.id, correlationId };
        });
      },
    },
    {
      method: "DELETE",
      path: "records/:kind/:id",
      roles: ["ADMIN"],
      handle: async (c) => {
        const kind = Kind.parse(c.req.params.kind),
          d = z
            .object({ expectedVersion: z.number().int().positive() })
            .strict()
            .parse(c.req.body);
        return db.transaction(async (tx) => {
          const correlationId = await context(tx, c),
            r = await tx.query(
              `DELETE FROM ${kind} WHERE id=$1 AND version=$2 RETURNING id`,
              [String(c.req.params.id), d.expectedVersion],
            );
          if (!r.rows.length) fail(409, "VERSION_CONFLICT");
          return { removed: true, correlationId };
        });
      },
    },
    {
      method: "GET",
      path: "export.csv",
      roles: ["ADMIN", "AUDITOR"],
      handle: async ({ req, res }) => {
        const rows = await events(req.query);
        const cell = (v: unknown) => {
          let s = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
          if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        };
        const keys = [
          "seq",
          "actor_id",
          "db_principal",
          "entity_type",
          "entity_id",
          "operation",
          "correlation_id",
          "ip",
          "user_agent",
          "occurred_at",
          "before_data",
          "after_data",
          "diff",
        ];
        res
          .type("text/csv")
          .setHeader(
            "Content-Disposition",
            'attachment; filename="audit-evidence.csv"',
          );
        res.send(
          "\uFEFF" +
            [
              keys.map(cell).join(","),
              ...rows.map((r) =>
                keys.map((k) => cell((r as any)[k])).join(","),
              ),
            ].join("\r\n"),
        );
      },
    },
  ];
  const result = await runtime({
    db,
    root: ROOT,
    slug: "audittrail-starter",
    users: USERS,
    routes,
    bootstrap: false,
  });
  return {
    ...result,
    db,
    dispose: async () => {
      await result.dispose();
      if (owner) await owner.close();
    },
  };
}
