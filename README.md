# AuditTrail Starter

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

