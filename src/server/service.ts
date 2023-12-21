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
