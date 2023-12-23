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
