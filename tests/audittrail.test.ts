import { beforeAll, afterAll, it, expect } from "vitest";
import request from "supertest";
import express from "express";
import { createService } from "../src/server/service.js";
let service: Awaited<ReturnType<typeof createService>>, host: express.Express;
const base = "/apps/audittrail-starter/api",
  tokens: Record<string, string> = {};
const get = (p = "workspace", id = "sam") =>
  request(host)
    .get(base + "/" + p)
    .set("Authorization", "Bearer " + tokens[id]);
const post = (p: string, body: any, id = "sam") =>
  request(host)
    .post(base + "/" + p)
    .set("Authorization", "Bearer " + tokens[id])
    .send(body);
const ops = (operations: any[], id = "sam") =>
  post("changesets", { operations }, id);
async function setting(id: string) {
  return (await get()).body.settings.find((r: any) => r.id === id);
}
async function count() {
  return Number(
    (await service.db.query<any>("SELECT count(*) AS n FROM audit_entries"))
      .rows[0].n,
  );
}
beforeAll(async () => {
  service = await createService();
  host = express();
  host.use("/apps/audittrail-starter", service.app);
  for (const id of ["sam", "ines", "leo"]) {
    const r = await request(host)
      .post(base + "/session")
      .set("X-Requested-With", "progression")
      .send({ userId: id, password: "demo-progress2023", channel: "mobile" });
    expect(r.status).toBe(201);
    tokens[id] = r.body.token;
  }
}, 30000);
afterAll(async () => service?.dispose());
it("runs with a non-owner application role that cannot rewrite, forge, truncate or disable audit protection", async () => {
  const security = (await get()).body.security;
  for (const k of [
    "can_update",
    "can_delete",
    "can_insert",
    "can_truncate",
    "can_create",
    "superuser",
    "privileged_role",
    "owner_membership",
    "can_disable_audit",
  ])
    expect(security[k]).toBe(false);
  if (process.env.EXPECTED_APP_ROLE) {
    expect(security.role).toBe(process.env.EXPECTED_APP_ROLE);
    expect(security.login).toBe(process.env.EXPECTED_APP_ROLE);
  }
  const member = await service.db.query<any>(
    "SELECT pg_has_role(current_user,tableowner,'MEMBER') AS owns FROM pg_tables WHERE tablename='audit_entries'",
  );
  expect(member.rows[0].owns).toBe(false);
  for (const sql of [
    "UPDATE audit_entries SET actor_id='forged'",
    "DELETE FROM audit_entries",
    "TRUNCATE audit_entries",
    "INSERT INTO audit_entries(entity_type) VALUES('forged')",
    "ALTER TABLE audit_entries DISABLE TRIGGER ALL",
  ])
    await expect(service.db.exec(sql)).rejects.toThrow(
      /permission denied|must be owner/,
    );
});
it("captures actor, actual DB principal, IP, user agent, generated correlation and structured before/after diff", async () => {
  const r = await setting("payments.daily_limit"),
    before = await count();
  const change = await ops(
    [
      {
        kind: "settings",
        id: r.id,
        value: { amountRwf: 300000 },
        expectedVersion: r.version,
      },
    ],
    "ines",
  )
    .set("User-Agent", "=FORMULA test agent")
    .set("X-Correlation-Id", "attacker-chosen")
    .set("X-Forwarded-For", "198.51.100.42");
  expect(change.status).toBe(201);
  const events = (await get("events?actor=ines&entity=payments.daily_limit"))
    .body.events;
  expect(events[0].actor_id).toBe("ines");
  expect(events[0].before_data.value.amountRwf).toBe(250000);
  expect(events[0].after_data.value.amountRwf).toBe(300000);
  expect(events[0].diff.value.before.amountRwf).toBe(250000);
  expect(events[0].correlation_id).toBe(change.headers["x-correlation-id"]);
  expect(events[0].correlation_id).not.toBe("attacker-chosen");
  expect(events[0].user_agent).toBe("=FORMULA test agent");
  expect(events[0].ip).not.toBe("198.51.100.42");
  if (process.env.EXPECTED_APP_ROLE)
    expect(events[0].db_principal).toBe(process.env.EXPECTED_APP_ROLE);
  expect(await count()).toBe(before + 1);
});
it("correlates a multi-record transaction and restricts policy editing to admins", async () => {
  const a = await setting("feature.instant_payouts"),
    p = (await get()).body.policies[0];
  const operations = [
    {
      kind: "settings",
      id: a.id,
      value: { enabled: true },
      expectedVersion: a.version,
    },
    {
      kind: "access_policies",
      id: p.id,
      value: {
        allowedRoles: ["MANAGER", "FINANCE"],
        requireSecondReviewer: true,
      },
      expectedVersion: p.version,
    },
  ];
  expect((await ops(operations, "ines")).status).toBe(403);
  const r = await ops(operations);
  expect(r.status).toBe(201);
  const records = (await get("events")).body.events.filter(
    (e: any) => e.correlation_id === r.body.correlationId,
  );
  expect(records).toHaveLength(2);
  expect(new Set(records.map((r: any) => r.entity_type)).size).toBe(2);
});
it("rolls both data and audit rows back when any changeset version is stale", async () => {
  const a = await setting("feature.instant_payouts"),
    b = await setting("security.session_minutes"),
    before = await count();
  const r = await ops([
    {
      kind: "settings",
      id: a.id,
      value: { enabled: false },
      expectedVersion: a.version,
    },
    { kind: "settings", id: b.id, value: { minutes: 5 }, expectedVersion: 999 },
  ]);
  expect(r.status).toBe(409);
  expect((await setting(a.id)).value).toEqual(a.value);
  expect((await setting(a.id)).version).toBe(a.version);
  expect(await count()).toBe(before);
});
it("allows exactly one racing optimistic update and audits only the winner", async () => {
  const a = await setting("security.session_minutes"),
    before = await count(),
    change = (minutes: number) => [
      {
        kind: "settings",
        id: a.id,
        value: { minutes },
        expectedVersion: a.version,
      },
    ];
  const r = await Promise.all([ops(change(30)), ops(change(45), "ines")]);
  expect(r.map((v) => v.status).sort()).toEqual([201, 409]);
  expect(await count()).toBe(before + 1);
});
it("rejects contextless SQL and does not leak request-local metadata through the pool", async () => {
  const a = await setting("security.session_minutes");
  await expect(
    service.db.query("UPDATE settings SET version=version+1 WHERE id=$1", [
      a.id,
    ]),
  ).rejects.toThrow(/AUDIT_CONTEXT_REQUIRED/);
  const context = await service.db.query<any>(
    "SELECT nullif(current_setting('app.actor_id',true),'') AS actor",
  );
  expect(context.rows[0].actor).toBeNull();
});
it("records inserts and deletes, supports keyset filtering and neutralizes CSV formula cells", async () => {
  let r = await post("records", {
    kind: "settings",
    id: "test.record",
    label: "Temporary control",
    value: { enabled: false },
  });
  expect(r.status).toBe(201);
  r = await request(host)
    .delete(base + "/records/settings/test.record")
    .set("Authorization", "Bearer " + tokens.sam)
    .send({ expectedVersion: 1 });
  expect(r.status).toBe(200);
  const rows = (await get("events?entity=test.record")).body.events;
  expect(rows.map((v: any) => v.operation)).toEqual(["DELETE", "INSERT"]);
  expect(rows[0].after_data).toBeNull();
  expect(rows[1].before_data).toBeNull();
  const filtered = (await get("events?before=" + rows[0].seq)).body.events;
  expect(filtered.every((r: any) => BigInt(r.seq) < BigInt(rows[0].seq))).toBe(
    true,
  );
  const csv = await get("export.csv?actor=ines", "leo");
  expect(csv.status).toBe(200);
  expect(csv.headers["content-disposition"]).toContain("audit-evidence.csv");
  expect(csv.text).toContain("'=FORMULA test agent");
});
it("denies unauthenticated reads, auditor writes, actor spoofing and duplicate changeset operations", async () => {
  expect((await request(host).get(base + "/workspace")).status).toBe(401);
  const a = await setting("security.session_minutes"),
    op = {
      kind: "settings",
      id: a.id,
      value: { minutes: 10 },
      expectedVersion: a.version,
    };
  expect((await ops([op], "leo")).status).toBe(403);
  expect(
    (await post("changesets", { actorId: "sam", operations: [op] }, "ines"))
      .status,
  ).toBe(400);
  expect((await ops([op, op])).status).toBe(400);
});
