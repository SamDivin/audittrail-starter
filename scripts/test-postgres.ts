import crypto from "node:crypto";
import pg from "pg";
import { spawnSync } from "node:child_process";
import { openDatabase } from "../src/server/database.js";
import { bootstrapDatabase } from "../src/server/bootstrap.js";
const raw = process.env.ADMIN_DATABASE_URL;
if (!raw)
  throw Error(
    "Set ADMIN_DATABASE_URL with disposable CREATE DATABASE/ROLE privileges",
  );
const admin = new pg.Pool({ connectionString: raw, max: 1 }),
  suffix = crypto.randomBytes(6).toString("hex"),
  name = "test_audit_" + suffix,
