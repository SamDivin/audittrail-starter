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
