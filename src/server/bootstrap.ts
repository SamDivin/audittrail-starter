import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Database } from "./database.js";
import { prepareIdentity, type Principal } from "./runtime.js";
export const USERS: Principal[] = [
  { id: "sam", name: "Sam Divin", role: "ADMIN" },
  { id: "ines", name: "Inès Keza", role: "EDITOR" },
  { id: "leo", name: "Léo Mugisha", role: "AUDITOR" },
];
export function safeRole(role: string) {
  if (!/^[a-z][a-z0-9_]{2,62}$/.test(role))
    throw Error("Use a safe lowercase PostgreSQL role name");
  return '"' + role + '"';
}
export async function bootstrapDatabase(owner: Database, role: string) {
  const qrole = safeRole(role);
  await prepareIdentity(owner, USERS);
  await owner.exec(
    fs.readFileSync(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "../../db/schema.sql",
      ),
      "utf8",
    ),
  );
  await owner.transaction(async (tx) => {
    await tx.query(
      "SELECT set_config('app.actor_id','system:bootstrap',true),set_config('app.correlation_id',$1,true),set_config('app.ip','local',true),set_config('app.user_agent','reviewed bootstrap',true)",
      [crypto.randomUUID()],
    );
    for (const [id, label, value] of [
      ["payments.daily_limit", "Daily payout limit", { amountRwf: 250000 }],
      ["feature.instant_payouts", "Instant payouts", { enabled: false }],
      ["security.session_minutes", "Session duration", { minutes: 60 }],
    ])
      await tx.query(
        "INSERT INTO settings(id,label,value) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [id, label, JSON.stringify(value)],
      );
