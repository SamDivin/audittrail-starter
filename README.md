# AuditTrail Starter

> **Current repository status:** Public personal repository [SamDivin/audittrail-starter](https://github.com/SamDivin/audittrail-starter). [Publication and timeline provenance](docs/PUBLICATION.md). Earlier pending-publication notes below are retained local-handover snapshots, superseded by this record.

**Month 24 / 48 · Q4 2023 retrospective curriculum · verified local implementation**

Real **Next.js 16.4.6 App Router** static frontend, **NestJS 11** controllers and **PostgreSQL 17** integration. The historical month labels the curriculum, not the date of implementation. No Q4 remote publication is claimed yet.

## Implemented

- Real NestJS API and Next.js evidence/control console, backed by PostgreSQL triggers rather than a simulated application-only log.
- INSERT/UPDATE/DELETE on settings and illustrative access policies capture actor ID, actual session login, source IP, bounded user agent, generated correlation UUID, full before/after JSON and structured top-level diffs.
- Multi-record changesets use optimistic versions and one transaction/correlation context. A failure rolls both data and its audit evidence back. Context uses transaction-local `set_config`, avoiding pool cross-request metadata leakage.
- The application login has SELECT-only access to the audit table: INSERT, UPDATE, DELETE and TRUNCATE are revoked. It does not own the tables, cannot create in the protected schema, cannot disable audit triggers and has no owner-role membership. Startup rejects an elevated or inadequately restricted login.
- A hardened SECURITY DEFINER trigger function writes to the fully qualified audit table; its direct EXECUTE permission is revoked from PUBLIC and the app role. The migration owner is separate from the application login, and the normal API never requires migration credentials.
- Actor/entity filters and keyset sequence cursors support review. CSV exports carry before/after/diff and metadata, neutralizing formula-like leading text. Current exports are bounded to 40 events per cursor/filter page, not an unbounded archive dump.
- PGlite preview uses SET LOCAL ROLE inside every transaction and clearly labels its owner-backed preview mode. Real PostgreSQL tests create a random **LOGIN** role with no elevated capabilities and assert current_user/session_user match it; privilege denial is tested using that connection, not by running a trigger as owner.

## Run

Node 20.19+ / Node 22 recommended. Python 3 is needed for InvoiceForge's independent money oracle.

```sh
npm ci
npm run build
npm start
# http://localhost:4024/apps/audittrail-starter/
```

Without DATABASE_URL this uses an in-memory PGlite PostgreSQL demo. DATABASE_PATH may point to a writable persistent portable data directory. The aggregate Workbench keeps only two heavy demos alive; LRU eviction resets in-memory data. That policy is not durable hosting.

Browser APIs use same-origin relative URLs; the service binds `0.0.0.0`, port `4024` or PORT. CSS, SVG and Next assets are local. Inline Next bootstrap scripts use CSP hashes derived from web-export; restart after rebuilding the export. No CDN scripts, fonts or image dependencies.

## Authentication

The selector lists seeded demo accounts. Default password: `demo-progress2023`, or DEMO_PASSWORD before the first seed. Password changes do not rotate existing database hashes automatically. Scrypt password hashes, opaque one-hour HttpOnly/SameSite sessions, Origin checks, required non-bearer mutation headers and role checks protect the showcase. Production mode requires explicit DEMO_AUTH_ENABLED=true, which opts into demo identity—not production readiness. No external SSO, account registration or secret vault is wired.

## Verification

```sh
npm run typecheck
npm test
ADMIN_DATABASE_URL=postgresql://admin:password@localhost:5432/postgres npm run test:postgres
npm audit --audit-level=moderate
```

**8 integration cases pass on each of PGlite and PostgreSQL 17.12.** The real-PostgreSQL runner uses random isolated databases and removes them in finally. It also creates and removes a random restricted LOGIN role and runs the suite using that login; the admin credential is only for test provisioning. Never run destructive tests against production.



[Architecture](docs/ARCHITECTURE.md) · [Executed evidence](docs/TEST_EVIDENCE.md) · [Dependency advisory snapshot](docs/DEPENDENCY_AUDIT.json) · [History provenance](docs/HISTORY_PROVENANCE.md)

## Deployment and boundaries

Append-only is a guarantee against the application role, not a hostile database owner/superuser or compromised migration credential. A compromised application DB connection could supply false app.actor_id context; db_principal still identifies the actual login. Actor identity is therefore an authenticated application assertion, not a cryptographic attestation of an individual. Illustrative policy records do not alter the seeded demo login roles. No external SIEM, WORM storage, hash-chain/PKI proof, PII retention/redaction process or compliance certification is implemented. Business mutations and evidence are atomic, but reads are not independently audited in this starter. Reviewed migrations, owner credential isolation, backup/restore and security/load review are deployment work.

Docker/Compose manifests are provided but were **not executed** in this sandbox. Rebuild the checked-in frontend export before packaging frontend changes. Provision production identity, reviewed schema migrations, a least-privilege runtime role, TLS, secret management, backup/restore drills, monitoring and independent load/security testing before using real data. The provided schema initialization is a demonstration bootstrap, not a production migration history.

**Publication:** Pending renewed authentication. Planned personal owner `SamDivin`, visibility **Public**. No organization, Q4 remote, historical commit graph, PR or Issue has been created by this batch.

## Real PostgreSQL provisioning — separate owner and app login

The application intentionally refuses a database-owner/superuser connection. Create an empty, dedicated database using your migration administrator. Set URL-encoded credentials in two distinct connection strings:

```sh
export DATABASE_URL='postgresql://audit_app:app-secret@localhost:5432/audittrail'
MIGRATION_DATABASE_URL='postgresql://migration_owner:owner-secret@localhost:5432/audittrail' npm run migrate
# Do not pass MIGRATION_DATABASE_URL to the normal application process.
DEMO_AUTH_ENABLED=true NODE_ENV=production npm start
```

The migration command creates a safe restricted login if missing, bootstraps schema/demo identities, installs SECURITY DEFINER audit triggers and applies grants. It does not silently rotate an existing role password or remove existing role memberships; review them deliberately. Runtime startup checks the effective audit write permissions, superuser/elevated flags, schema CREATE, owner membership and ability to set session_replication_role. The runtime role is not granted CREATE ROLE/DATABASE, audit INSERT/UPDATE/DELETE/TRUNCATE, table ownership or direct trigger-function EXECUTE.

For the provided Compose, generate **distinct hex secrets** (for example with `openssl rand -hex 24`) for DB_PASSWORD and APP_DB_PASSWORD. Hex avoids connection-URL interpolation ambiguity. Set DEMO_PASSWORD separately, then run `docker compose up --build`. A one-shot migration service receives owner credentials; the app service receives only the restricted connection. Compose was not executed here. Use an actual secret manager/TLS and a reviewed migration process in production, not environment files committed to source.

The `test:postgres` runner needs CREATE DATABASE/ROLE on ADMIN_DATABASE_URL only for provisioning and cleanup. It runs the actual tests using a newly created non-owner login with a random ephemeral password; no credential is saved in the repository or test report.
