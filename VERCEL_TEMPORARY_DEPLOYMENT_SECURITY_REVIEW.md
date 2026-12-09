# Vercel Temporary Deployment: Security and Readiness Review

**Scope:** Vite/React client, Express/PostgreSQL API, Moodle integration, local deployment files, dependency manifests, and the existing build artifact. This is a static review; no Vercel project, database, or deployment was available to test. Secret values are deliberately not reproduced.

## Verdict

**Status:** NOT READY — DEPLOYMENT BLOCKER  
**Deployment type:** Temporary Vercel deployment  
**Risk level:** Critical  
**Can this system be temporarily deployed to Vercel right now?** **NO.**

The current project will not reliably expose its API on Vercel: it is configured as a Vite static build, has no `vercel.json` or Vercel function entry point, and its Express application is at `server/index.ts`. The local Vite-only `/api` proxy is not part of a production build. Therefore the frontend's same-origin `/api/*` requests will not reach this API. Direct navigation to client-side routes also needs an SPA fallback rewrite.

It also must not be uploaded as-is because a local `.env` with configured values and a 64 MB event-log CSV containing personal-data columns are present without a `.vercelignore`. Vercel documents that files not excluded by `.vercelignore` are uploaded during deployment. The current runtime design would additionally execute schema-changing SQL on function initialization and use a per-instance in-memory rate-limit map, both unsuitable controls for a serverless deployment.

This is **not** a production-readiness certification. After the required changes, the appropriate outcome would be a protected, time-limited preview/QA deployment only.

## Must fix before temporary deployment

### D1 — No Vercel API deployment path or SPA routing configuration

- **Severity:** Critical
- **Location:** `package.json`, `vite.config.ts`, `server/index.ts`; no `vercel.json` or `api/` directory exists.
- **Risk:** Vercel will build the Vite frontend (`npm run build`), but no configuration maps `/api/*` to the Express application. `vite.config.ts` proxies `/api` only while the local Vite dev server is running. The Express app lives in `server/index.ts`, not one of Vercel's documented zero-configuration Express discovery locations (root or `src`), and it is never imported by the Vite build.
- **Why it blocks deployment:** Login and all persistence calls use `/api/*` when `VITE_API_URL` is unset. On the current deployment shape they will fail or be served as static-route misses. Browser history routes such as `/prism/scores` also lack a fallback to `index.html`.
- **Required fix:** Create a Vercel Node.js function entry point that exports the Express `app` (or deploy the API elsewhere and configure a deliberate external rewrite). Keep `app.listen` exclusively in a local-development bootstrap, not in the function entry. Add verified Vercel routing: `/api/:path*` must reach that function and all non-API application routes must rewrite to the Vite `index.html`. Explicitly use the Node.js runtime; this code uses `pg`, `node:crypto`, and Node-oriented Express APIs and is not Edge-runtime compatible. Validate the deployment with `vercel dev` and a protected preview before inviting users.

### D2 — Sensitive local files are eligible for deployment upload

- **Severity:** Critical
- **Location:** root `.env`, `logs_20260904-1523.csv`, `BATCH 3 LOGS.xlsx`; no `.vercelignore` exists.
- **Risk:** The local `.env` contains configured server credentials/secrets. The CSV header includes user names and IP addresses and is approximately 64 MB. Neither data file is imported into the Vite application and there is no `public/` directory, but no Vercel-specific exclusion/allowlist exists.
- **Why it blocks deployment:** A temporary deployment must not upload unneeded secrets or personal-data test logs to the deployment provider. `.gitignore` does not establish a Vercel upload allowlist. Vercel's documented default exclusions include `.env.local` and `.env.*.local`, but not the root `.env` used here.
- **Required fix:** Before linking or deploying, move sensitive local values out of the project directory or add a root `.vercelignore` allowlist. At a minimum exclude `.env`, `*.csv`, `*.xlsx`, the audit/review artifacts if not required, and any local exports/logs. Prefer an allowlist that includes only source, package manifests/lockfile, the function entry, Vite config, static assets actually needed, and `vercel.json`. Re-check the Vercel upload file list before deployment.

### D3 — Runtime initialization performs migrations and destructive data changes

- **Severity:** Critical
- **Location:** `initializeDatabase()` and the unconditional call before `app.listen` in `server/index.ts` (lines 74–170 and 1045–1053).
- **Risk:** Initialization runs `CREATE TABLE`, `ALTER TABLE`, index creation, data updates, and `DELETE FROM contact_batches` against named sample ids. Vercel function instances can initialize more than once and concurrently. The production database role would require DDL and broad DML rights merely to serve requests.
- **Why it blocks deployment:** Cold starts/concurrent instances can race DDL and operational data changes. A database user with runtime schema-alter privileges violates least privilege and turns a function restart into a data-migration event. `process.exit(1)`/a port listener is also a local-server lifecycle assumption.
- **Required fix:** Move all schema/data changes into an idempotent, versioned migration step run once by a controlled deployment/operations job. Remove runtime DDL, role normalization, and sample-data deletion. Use a restricted runtime database role. Make the function fail closed with a generic error/readiness result if migrations have not completed.

### D4 — Serverless database connection and region plan are not configured

- **Severity:** High
- **Location:** `new Pool({ connectionString: databaseUrl })` in `server/index.ts` (line 28); no Vercel function/region configuration.
- **Risk:** Every scaled function instance can own the default `pg` pool. There is no explicit pool maximum, idle policy, SSL/TLS requirement, statement timeout, connection timeout, or function region near the database. The code does release transaction clients, which is positive, but it relies on process lifetime that is not guaranteed in serverless execution.
- **Why it blocks deployment:** A short traffic burst can exhaust a traditional PostgreSQL server's connection limit or create unstable cold-start performance. The API also uses long Moodle operations that can retain a database connection/request path longer than appropriate.
- **Required fix:** Use the database provider's serverless-compatible pooler/HTTP driver or configure a small, bounded pool suitable for function instances, TLS, timeouts, and a Vercel region close to the database. Verify database network allowlisting/firewall rules and use separate migration/runtime credentials. Load-test connection count under concurrent preview traffic.

### D5 — Temporary deployment has no verified access barrier and exposes expensive administrative integrations

- **Severity:** High
- **Location:** no Vercel Deployment Protection configuration is available; `/api/auth/login`, `/api/moodle/*`, `PUT /api/batches`, and `POST /api/records/import` in `server/index.ts`.
- **Risk:** A public deployment is discoverable and automatable. Login has no rate limit. The Moodle endpoints allow any authenticated admin to trigger expensive third-party calls; `POST /api/moodle/scorm-interactions` permits up to 25,000 track jobs per request after earlier discovery calls. The previous API audit shows “Sync All” can invoke that flow 11 times, yielding a code-derived upper bound of `1 + 11 × (6 + U + J)` Moodle calls, where `U` is matched users and `J` can be 25,000.
- **Why it blocks deployment:** Vercel's edge/network protection does not replace application-level admission control, and the current per-process 20-request/minute Moodle counter does not cap downstream work or concurrent operations. A temporary deployment must not become an unrestricted access point to internal records and Moodle data.
- **Required fix:** Enable Vercel Authentication for **All Deployments** (or an equivalent access layer with a strictly limited invite list) before sharing a URL. Do not expose a public production alias. For the temporary build, either disable all Moodle synchronization routes/UI and large import/bulk-write functionality, or implement the P0 controls from the API audit: shared cost-aware limits, per-user/global concurrency caps, hard preflight work budgets, and end-to-end operation deadlines. Add IP/account/global throttling to login regardless of Vercel protection.

### D6 — CORS, security headers, and preview-origin configuration are incomplete

- **Severity:** High
- **Location:** CORS middleware in `server/index.ts` (lines 66–71); no `vercel.json` headers configuration or security-header middleware.
- **Risk:** CORS is allowlist-based, which is good, but the required Vercel preview/production origin has not been verified. Preview URLs change by branch/commit; a wildcard is not implemented and should not be added blindly. No Content Security Policy, `X-Content-Type-Options`, frame-ancestors/X-Frame-Options, Referrer-Policy, Permissions-Policy, or explicit HTTPS security policy is configured. The bearer token is stored in `localStorage`/`sessionStorage`, so an XSS compromise can extract it.
- **Why it blocks deployment:** A temporary deployment needs an exact, working origin policy and browser hardening before it holds user and learner data. Misconfiguration can either break login/API calls or lead to a later overly broad CORS workaround.
- **Required fix:** Use one stable protected preview alias/domain and set `APP_URL` and `ALLOWED_ORIGINS` to its exact HTTPS origin for the matching Vercel environment. Keep `VITE_API_URL` empty for same-origin API calls (or use only a public HTTPS URL; `VITE_*` values are build-time client-visible). Add a tested CSP tailored to the app's required Google Fonts origins, `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'`/equivalent frame protection, Referrer-Policy, Permissions-Policy, and HSTS where applicable. Test preflight and rejected origins; do not use `Access-Control-Allow-Origin: *`.

## Should fix before temporary deployment

- **Unbounded persistence requests:** `PUT /api/batches` deletes and reinserts every batch; `POST /api/records/import` sequentially upserts arbitrary record counts within only the 10 MB parser limit. If these features remain enabled, add server-side schema/count/string bounds, a write limiter, optimistic concurrency, database statement/lock timeouts, and an active-operation limit.
- **Rate limits are not deployment-grade:** `moodleRequests` is a module-local `Map`, loses state on restart, varies by function instance, never cleans inactive keys, and has no concurrency or cost quota. Use a shared store or disable Moodle sync. Add a general authenticated-read/write limiter and a public health limiter.
- **Authentication session revocation:** Token signature/expiry and database-backed active status are verified server-side. However, an 8-hour signed bearer token remains usable after a password change/reset unless the account is disabled; there is no token/session version. Add a session-version or revocation field and rotate it on password/reset/role changes.
- **Authorization model needs a business decision:** Active users can read all records, contacts, scores, statistics, and quiz batches. Admins can modify/delete global resources by id; no resource ownership/tenant check exists. The server correctly ignores the client-supplied `createdByRole`, verifies the actual role from the database, enforces self-only password change, and protects user reset/listing as superadmin-only. The broad dataset access is confirmed; whether it violates intended policy cannot be determined from code. For a temporary review with non-production data and a narrow invite list it can be accepted consciously; otherwise add resource scope/ownership checks.
- **Logging is not structured or redacted:** Handlers use `console.error(message, error)`. No request, login-failure, rate-limit, cost, suspicious-activity, or audit-event logging exists. Error responses are generally generic and do not return stack traces or configured secret values, which is positive, but raw error objects may be retained in provider logs. Add structured, redacted logs and alerts before inviting multiple reviewers.
- **Client token/data persistence:** Auth tokens may be persisted in browser storage when “remember” is selected; records, users, and activity logs are also written to local storage. No unsafe HTML sink (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write`) was found, so there is no confirmed XSS exploit in the reviewed code. Nonetheless use the CSP above, clear cached data on logout, and consider HttpOnly same-site cookies in a future authentication redesign.
- **No server-side validation schema for most JSONB write routes:** Batch, score, statistics, and quiz routes only check a few required properties. SQL injection is not found—the reviewed queries use parameter placeholders—but server-side type/shape/length validation is needed to resist malformed, oversized, or expensive JSON.
- **Public health endpoint:** `GET /api/health` is intentionally unauthenticated and executes `SELECT 1`. Restrict it to platform monitoring/network access or rate-limit it; do not expose database status as a public service health signal.

## Can defer until production hardening

- Convert the bespoke HMAC bearer-token implementation to a managed/standard session solution with refresh/revocation/audit capabilities, after threat-model and UX review.
- Replace high-cost Moodle fan-out with durable, deduplicated bounded jobs, a shared cache, circuit breaker, and cost quotas. This is required before public or broad internal use; a tightly protected temporary build may instead disable it.
- Add ETags, pagination/projections, client query caching, and efficient resource-level updates rather than full collection reads/writes.
- Add a CI pipeline for lint, dependency audit, secret scanning, schema migrations, integration tests, and preview security checks.
- Add a source-code repository with protected branches and history scanning. No `.git` metadata was available in this workspace, so committed-state/history and CI/CD configuration could not be audited.
- Review/remediate `metadata.json` declaring `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`; no matching Gemini integration, key, dependency, or route was found. Remove or correct the stale declaration if any deployment platform consumes it.

## Vercel behavior that differs from local development

| Local assumption | Current code | Vercel impact / required adaptation |
|---|---|---|
| Two persistent processes | `npm run dev` starts `tsx server/index.ts` and Vite concurrently. | Vercel does not run this `concurrently` development workflow. Serve the React build statically and expose the Express API as a Node.js function or separate API service. |
| Vite dev proxy | `vite.config.ts` maps `/api` to `127.0.0.1:3004`. | The proxy is development-server-only. It does not forward production Vercel requests. |
| Process listener and startup sequence | `app.listen`, `initializeDatabase`, `process.exit`. | Use a function export and external migration lifecycle. Avoid treating function initialization as a once-only process start. |
| Process memory is shared | Moodle limiter uses a `Map`. | State is per warm function instance and disappears on cold start; it cannot enforce deployment-wide limits. |
| Traditional PostgreSQL pool | Default `pg` pool is global in a local server. | Function scaling can multiply pools/connections; use a serverless pooler or explicitly bounded configuration. |
| Long synchronous work | Moodle per-call timeout is 60 seconds and routes fan out thousands of calls. | Function duration/concurrency/cost constraints make this inappropriate for request-response work. Disable or queue/bound it. |
| SPA development fallback | Vite dev server serves the app during navigation. | Direct paths need an explicit static fallback rewrite while preserving `/api/*`. |
| Local environment file | `dotenv/config` reads `.env`. | Configure server secrets in Vercel's environment manager per Preview/Production and redeploy after changes. Do not upload/ship the local file. |
| Filesystem | No server filesystem writes were found. Browser-only spreadsheet parsing/export uses browser APIs. | No persistent filesystem migration is required. There are no WebSockets, server polling loops, cron tasks, background workers, or file-upload API handlers in the reviewed code. |

Vercel supports Express through the Node.js runtime, but the application needs a supported entry point and a function-aware lifecycle. Vercel also recommends connection pooling appropriate to functions because serverless scaling can exhaust traditional database connections. [Express on Vercel](https://vercel.com/docs/frameworks/backend/express), [connection pooling guidance](https://vercel.com/kb/guide/connection-pooling-with-functions).

## Secrets, development settings, and dependencies

### Secret audit result

- The local `.env` is present and contains configured values for `DATABASE_URL`, `ADMIN_PASSWORD`, `AUTH_SECRET`, and `MOODLE_TOKEN`, among other configuration values. Their values were not printed or copied.
- `.env*` is excluded by `.gitignore`, and `.env.example` contains placeholders only. There is no Git metadata available here to prove a secret was never committed or inspect history.
- Server-only secrets are referenced via `process.env` in `server/index.ts`/`server/moodle.ts`; no `DATABASE_URL`, `AUTH_SECRET`, `ADMIN_PASSWORD`, or `MOODLE_TOKEN` reference was found in client source or the current `dist` artifact.
- The only client environment variable is `VITE_API_URL`. It is intentionally public because Vite embeds `VITE_*` values into the client build; it must never contain a credential or token.
- The current `dist` contains no source maps and the reviewed high-confidence secret patterns did not match its files. This does not replace a deployment-time secret scan.
- No hard-coded credential, private-key literal, or API token was found in reviewed source outside environment/configuration files. Error responses are mostly generic and no handler returns a server secret.
- `console.error(..., error)` means log redaction is **not verified**. Do not log request authorization headers, request bodies, passwords, or raw third-party error responses in future changes.

### Development/debug audit result

- No debug routes, test/seed APIs, authentication bypasses, server command execution, SSRF from client-provided URLs, server filesystem writes, WebSockets, queues, cron configuration, or background workers were found.
- The development-only localhost CORS origins and local Moodle HTTP exception are guarded by `NODE_ENV !== 'production'`. Confirm the deployed function has `NODE_ENV=production`; do not rely on frontend settings to protect the API.
- The root event log and spreadsheet are not used by the application. They should be excluded, not treated as sample static content.
- `npm audit --json` and `npm audit --omit=dev --json` both reported zero known vulnerabilities at review time. TypeScript checking passes with `npm.cmd run lint`.

## Public endpoint inventory

All routes below are externally reachable if the deployment URL is reachable; CORS only constrains cooperating browsers, not direct HTTP clients. “10 MB” is the global JSON parser maximum, not full schema validation.

| Endpoint(s) | Authentication / authorization | Rate limit | Validation / size | Expensive or sensitive behavior | Temporary-deployment decision |
|---|---|---|---|---|---|
| `GET /api/health` | None | None | No body | DB `SELECT 1`, exposes database availability | Restrict/rate-limit. |
| `POST /api/auth/login` | None | None | Required username/password; 10 MB parser | DB lookup and bcrypt; token issuance | Add IP/account/global throttles. |
| `GET /api/auth/session` | Signed token + active database account | None | N/A | User profile data; DB lookup | Accept only behind deployment protection; add general rate limit. |
| `POST /api/auth/register` | Superadmin | None | Basic name/username/password rules; 10 MB parser | Creates accounts, bcrypt | Admin write rate/audit; valid server-side role enforcement exists. |
| `POST /api/auth/change-password` | Signed token, active account, self id | None | Basic password length; 10 MB parser | Bcrypt / account security | Add throttling and token revocation. |
| `GET /api/users` | Superadmin | None | N/A | User directory data | Paginate/audit/rate-limit. |
| `POST /api/users/:id/reset-password` | Superadmin; prevents superadmin/self reset | None | Password minimum only; 10 MB parser | Bcrypt, account takeover impact | Audit, rate-limit, revoke sessions. |
| `GET /api/moodle/status`, `/courses` | Admin or superadmin | Process-local 20/min/user | N/A | Third-party API, course data | Disable or cache/shared-limit. |
| `POST /api/moodle/enrollment-status` | Admin or superadmin | Same | Email format, <=1,000 | `1 + C` Moodle calls across courses | Disable or bounded, queued/cached sync. |
| `POST /api/moodle/scorm-completions` | Admin or superadmin | Same | Course/quiz/email validation, <=1,000 | `3 + U` Moodle calls | Disable or strict cost/concurrency cap. |
| `GET /api/moodle/grades` | Admin or superadmin | Same | Positive integer course id | Three Moodle calls; grade/PII exposure | Disable or cache/filter/rate-limit. |
| `POST /api/moodle/scorm-interactions` | Admin or superadmin | Same | Course/SCORM/quiz/email validation, <=1,000, late jobs <=25,000 | `3 + U + J` Moodle calls, `J <=25,000` | Must disable or redesign before sharing. |
| `GET /api/records`, `/batches`, `/score-batches`, `/statistics-batches`, `/quiz-batches` | Any active authenticated account | None | N/A | Full collections, potentially PII/learner data | Deployment protection, least-privilege decision, pagination/rate limit. |
| `POST /api/records/import` | Admin or superadmin | None | Array only; global 10 MB | Sequential DB upsert per row | Disable or bound/queue. |
| `PUT /api/batches` | Admin or superadmin | None | Array only; global 10 MB | Deletes all batches then reinserts full collection | Must replace/disable for temporary use. |
| `DELETE /api/batches/:id` | Admin or superadmin | None | Path not shape-limited, SQL parameterized | Cascading deletes of linked records | Audit/version/soft-delete consideration. |
| `POST`/`DELETE` score, statistics, quiz batches | Admin or superadmin | None | Minimal required fields; global 10 MB | JSONB writes/deletes | Add schema/size/write controls. |

## Security control verification

| Required control | Status | Evidence / condition |
|---|---|---|
| Secrets protected | **Partial — blocker until upload exclusion** | No code literals found; server/client separation is sound; root `.env` and PII files need `.vercelignore`/removal. |
| Authentication verified | **Yes, with gap** | HMAC token expiry/signature and active account are checked server-side; login lacks throttling. |
| Authorization verified | **Partial** | Role checks server-side; user ownership for password change is enforced; all active users have broad collection read access and resource ownership is absent. |
| Public endpoints reviewed | **Yes** | Inventory above; health and login are unauthenticated. |
| Rate limits verified | **No** | Only process-local Moodle request counter; no general/login/write controls. |
| Usage limits verified | **No** | 10 MB parser only; imports/batches and Moodle work lack safe hard bounds. |
| Retry caps verified | **Partial** | No automatic retries; Moodle has 60-second per-call timeout only. |
| Infinite-loop protection verified | **Partial** | No unbounded loops/jobs found; finite Moodle work cap is operationally unsafe. |
| Expensive endpoints protected | **No** | Admin role plus 20/min ingress is inadequate for high amplification. |
| Input validation verified | **Partial** | SQL parameters and Moodle basic validation are present; most write payloads lack schemas/bounds. |
| CORS verified | **Partial** | Origin allowlist exists; Vercel origin/configuration and preflight not yet tested. |
| Security headers verified | **No** | No application/Vercel header configuration found. |
| Database access secured | **No** | URL is server-only, but runtime DDL/broad privileges and serverless pooling plan are unsuitable. |
| Third-party API access secured | **Partial** | Moodle token remains server-only; no cost, concurrency, or cache protection. |
| Logs sanitized | **No** | No structured redaction policy; raw error objects logged. |
| Development/debug endpoints disabled | **Yes** | No debug/test/seed route found; verify `NODE_ENV=production`. |
| Vercel configuration reviewed | **No configuration exists** | Function, route, region, headers, ignore list, and deployment protection must be created/verified. |
| Temporary deployment access appropriately restricted | **Not verified — blocker** | Enable Vercel Authentication for All Deployments and restrict invite/share access before sharing. |

## Minimum safe deployment sequence

1. Create a Vercel Node.js API-function entry and static/API/SPA route configuration; remove process-start assumptions.
2. Add `.vercelignore` allowlist and ensure the local `.env`, raw CSV/XLSX data, exports, and logs are not uploaded. Scan the Vercel upload/build output.
3. Run migrations once outside function initialization; provision least-privilege, TLS-enabled, serverless-compatible PostgreSQL access in the selected function region.
4. Configure only server-side Vercel variables as sensitive: `DATABASE_URL`, `AUTH_SECRET`, `ADMIN_PASSWORD`, and `MOODLE_TOKEN`. Configure `ADMIN_USERNAME`, `ADMIN_EMAIL`, `MOODLE_BASE_URL`, exact `APP_URL`, and exact `ALLOWED_ORIGINS` per target environment. Do not configure secrets under `VITE_*`. Redeploy after environment changes.
5. Enable Vercel Authentication for All Deployments and invite only required reviewers. Do not use a public production alias for this temporary review.
6. Disable Moodle sync and the full batch-replacement/import endpoints for the temporary build, or first implement their admission controls and hard limits. Add login throttling in either case.
7. Add tested Vercel/API security headers and exact CORS. Confirm HTTPS-only origin behavior.
8. Deploy a protected preview, perform the checklist below, and delete the deployment/rotate temporary credentials after the review ends.

Vercel supports deployment protection via Vercel Authentication and documents that it can limit access to authorized users; restrict the review to the smallest necessary group. [Deployment Protection](https://vercel.com/docs/deployment-protection), [methods to protect deployments](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments). Use Vercel-sensitive environment variables and keep server secrets outside `VITE_*` values. [Environment variables](https://vercel.com/docs/environment-variables), [sensitive environment variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables). Exclude local files explicitly with `.vercelignore`. [Vercel ignore files](https://vercel.com/docs/deployments/vercel-ignore).

## Post-deployment checklist

- [ ] Protected URL requires Vercel access authentication before the application login page; only named reviewers can open it.
- [ ] Root page and every direct SPA route (`/overview`, `/prism/scores`, etc.) load; `/api/*` is handled by the Node.js function rather than static fallback.
- [ ] Login, logout, token expiry, forced password-change flow, admin checks, and self-only password change work.
- [ ] A normal user cannot call admin/Moodle/write routes directly; a superadmin-only user route remains restricted.
- [ ] Every required Vercel environment variable exists in the right Preview/Production target; sensitive values are hidden; no `VITE_*` key contains a secret.
- [ ] Database connection uses TLS/pooler, remains below provider connection limits under concurrent requests, and migrations do not run during function invocation.
- [ ] The exact protected origin passes CORS/preflight; an unapproved origin receives no browser CORS access.
- [ ] CSP/frame/referrer/MIME/permissions headers are present on both static and API responses; HSTS is validated on the final HTTPS domain.
- [ ] Requests/responses and generated client artifacts contain no database URL, password, token, or Moodle secret; source maps are absent or access-restricted.
- [ ] The Vercel upload list excludes `.env`, event logs, spreadsheets, local exports, and other PII files.
- [ ] Login and health rate limits return correct 429/`Retry-After`; general write limits are exercised.
- [ ] Expensive Moodle sync, batch replacement, and large import are disabled or reject over budget before downstream/database work starts.
- [ ] Third-party failure produces a generic response, a bounded duration, redacted structured logs, and no retry storm.
- [ ] Logs/observability contain no passwords, authorization headers, tokens, or PII; alerting covers auth failures, limiter denials, database connection failures, and Moodle failures/cost.
- [ ] No localhost, development API proxy, public debug endpoint, or test/seed route is reachable in the deployed environment.
- [ ] No background workers/cron tasks are unexpectedly configured; none were found in this codebase.
- [ ] After QA ends, remove the deployment access, delete preview data, rotate temporary admin/database/Moodle credentials if they were used, and review logs.
