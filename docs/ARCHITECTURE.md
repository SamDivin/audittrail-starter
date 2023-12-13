# AuditTrail Starter: invariants and trust boundaries

## Flow

Local Next.js export → real NestJS route/controller → session/role and strict Zod validation → bound SQL parameters → transactional domain change → audit evidence. Runtime/auth helpers live in src/server/runtime.ts; domain service in service.ts; database invariants in db/schema.sql. No browser-side total, table identity or actor assertion is trusted for authoritative writes.

- Real NestJS API and Next.js evidence/control console, backed by PostgreSQL triggers rather than a simulated application-only log.
- INSERT/UPDATE/DELETE on settings and illustrative access policies capture actor ID, actual session login, source IP, bounded user agent, generated correlation UUID, full before/after JSON and structured top-level diffs.
- Multi-record changesets use optimistic versions and one transaction/correlation context. A failure rolls both data and its audit evidence back. Context uses transaction-local `set_config`, avoiding pool cross-request metadata leakage.
- The application login has SELECT-only access to the audit table: INSERT, UPDATE, DELETE and TRUNCATE are revoked. It does not own the tables, cannot create in the protected schema, cannot disable audit triggers and has no owner-role membership. Startup rejects an elevated or inadequately restricted login.
- A hardened SECURITY DEFINER trigger function writes to the fully qualified audit table; its direct EXECUTE permission is revoked from PUBLIC and the app role. The migration owner is separate from the application login, and the normal API never requires migration credentials.
- Actor/entity filters and keyset sequence cursors support review. CSV exports carry before/after/diff and metadata, neutralizing formula-like leading text. Current exports are bounded to 40 events per cursor/filter page, not an unbounded archive dump.
- PGlite preview uses SET LOCAL ROLE inside every transaction and clearly labels its owner-backed preview mode. Real PostgreSQL tests create a random **LOGIN** role with no elevated capabilities and assert current_user/session_user match it; privilege denial is tested using that connection, not by running a trigger as owner.

## Boundaries

Append-only is a guarantee against the application role, not a hostile database owner/superuser or compromised migration credential. A compromised application DB connection could supply false app.actor_id context; db_principal still identifies the actual login. Actor identity is therefore an authenticated application assertion, not a cryptographic attestation of an individual. Illustrative policy records do not alter the seeded demo login roles. No external SIEM, WORM storage, hash-chain/PKI proof, PII retention/redaction process or compliance certification is implemented. Business mutations and evidence are atomic, but reads are not independently audited in this starter. Reviewed migrations, owner credential isolation, backup/restore and security/load review are deployment work.

## Shared operational limits
