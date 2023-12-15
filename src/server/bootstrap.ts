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
