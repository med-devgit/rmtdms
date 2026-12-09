# API Efficiency, Reliability & Abuse-Resistance Audit

**Scope reviewed:** React client in `src/`, Express API in `server/index.ts`, and the Moodle client in `server/moodle.ts`.

**Method:** static code trace of every `fetch`, Express route, persistence loop, and repeated React effect. No load test or production telemetry was available, so request counts below are code-derived upper bounds or formulas, not observed traffic. No application code was modified as part of this audit.

## Executive summary

The primary risk is request amplification against Moodle. `POST /api/moodle/scorm-interactions` turns one authenticated request into a request for the course SCORM metadata, enrolled users, SCOs, every selected user's attempt count, and one track request per user-attempt-SCO combination. It permits up to **25,000 track jobs** after making the preceding calls. The browser's “sync all” feature invokes this flow once per configured quiz (11 quizzes). The only limiter is 20 HTTP requests/user/minute; it limits ingress, not the work started by each accepted request, does not cap concurrent work, is process-local, and has no downstream quota.

Two data-writing routes are also unbounded within the 10 MB JSON parser ceiling. `PUT /api/batches` deletes every batch and reinserts every submitted batch sequentially. `POST /api/records/import` issues one upsert per submitted record in one transaction. Both are callable by any authenticated admin and can monopolize a PostgreSQL connection, cause large write amplification, and lose concurrent updates. The frontend makes the first route especially noisy by saving the complete batch collection on every relevant state update.

There is no general rate limiting, quota system, concurrency limit, request timeout, database statement timeout, response cache, or request coalescing. Login is fully unthrottled. Moodle has a per-user in-memory fixed-window counter, but all other API routes, including import and write-heavy routes, have no meaningful traffic control. The one existing Moodle timeout is 60 seconds **per remote call**, rather than a bounded end-to-end operation deadline.

No retries, polling requests, recursive routes, webhook handlers, queues, or background jobs were found. That avoids retry storms and obvious infinite loops today, but failures can hold requests open for long periods and clients cannot cancel the work once it has begun. The top implementation priority is to turn expensive Moodle syncs into bounded, deduplicated jobs with a shared limiter and quota, then eliminate whole-collection saves and unbounded imports.

## Confirmed critical findings

### C1 — SCORM interaction sync has extreme, user-controlled Moodle amplification

- **Severity:** Critical
- **Location:** `POST /api/moodle/scorm-interactions` in `server/index.ts` (lines 666–781); browser callers in `src/pages/QuizResultsPage.tsx` (lines 718–834).
- **Problem:** The route accepts up to 1,000 email values. It calls Moodle for SCORM discovery, enrolled users, SCO data, one attempt count per matching user, then one SCO-track request for every `(user, attempt, SCO)` job. It only rejects after building `jobs` when there are more than 25,000. Eight workers issue remote calls concurrently.
- **How it is triggered:** Any authenticated admin can invoke the route directly. In the UI, “Sync current quiz” invokes it once; “Sync all” iterates all configured quizzes. The latter has 4 Executive Briefing and 7 Intro Course quizzes, so it makes up to 11 interaction-route calls serially.
- **Impact:** A request makes `3 + U + J` Moodle calls, where `U` is matched users and `J` is matching user-attempt-SCO jobs, with `J <= 25,000`. The browser's Sync All additionally calls the grades route in parallel for each quiz, adding three Moodle calls each, so the code path is at least `1 + 11 × (6 + U + J)` remote calls for its 11 quizzes (the initial 1 is course discovery). At the per-request maximum, the track portion alone can reach 275,000 requests in one user action. Eight concurrent remote calls can also exhaust Moodle capacity even before the response completes.
- **Evidence:** `jobs` is built from all selected users, each attempt, and every SCO; `if (jobs.length > 25_000)` occurs only after the attempt-count calls. `worker()` then calls `mod_scorm_get_scorm_sco_tracks` once per job. The only limiter around this route is the shared `/api/moodle` 20-request/minute HTTP counter.
- **Recommended fix:** Make the UI submit an asynchronous, durable sync job. Before calling Moodle, enforce hard inputs and a cost budget (for example: a small fixed participant limit per job, attempt limit per user, SCO limit, and a maximum calculated work-unit budget). Use a Redis-backed per-user and global concurrency limiter; allow at most one active SCORM job per user and a small global remote-concurrency limit. Deduplicate jobs by a normalized `(course, scorm/quiz, participant-set version)` key. Prefer a Moodle bulk/report endpoint or custom server-side report over per-user/per-SCO track fetching. Return a 202 job id and make status polling explicitly bounded and rate-limited. Do not merely lower `25,000`: the current cap is still too high, and it is checked too late.

### C2 — Full collection overwrite turns ordinary UI changes into destructive, high-write requests

- **Severity:** Critical
- **Location:** `PUT /api/batches` in `server/index.ts` (lines 814–841); autosave effect in `src/pages/PrismContactDatabasePage.tsx` (lines 118–123).
- **Problem:** Every request deletes all `contact_batches` rows, then reinserts every supplied batch one at a time inside a transaction. The frontend calls `api.saveBatches(batches)` whenever the `batches` state changes after initial loading. Batch state contains records, groups, statuses, and presentation settings.
- **How it is triggered:** Any admin can send a body up to the 10 MB JSON limit. In normal use, editing a batch, changing group status, changing a visible column, adding contacts, or other batch-state changes can cause a full collection save. Repeated state updates can create overlapping saves; there is no debounce, in-flight serialization, version check, or cancellation.
- **Impact:** One logical change causes `1 DELETE + B INSERT` database statements and writes every JSONB batch payload, where `B` is all batches, not the edited one. Concurrent users can overwrite one another with stale full snapshots. An abusive admin can repeatedly send valid 10 MB collections and hold database resources; a failed/in-flight request has no client deadline.
- **Evidence:** The handler executes `DELETE FROM contact_batches` followed by `for (const batch of batches) await client.query(INSERT...)`. The effect has no debounce and catches save errors without surfacing or retry policy.
- **Recommended fix:** Replace the collection-replacement API with single-resource create/update/delete endpoints, optimistic concurrency (`version`/ETag or `updated_at` compare-and-swap), and a transactional set-based upsert where an intentional bulk replace is truly required. Debounce autosave (for example 500–1,000 ms), serialize one in-flight save per batch, coalesce changes, and retain an explicit Save action for large updates. Impose server-side caps on number of batches, records/group, groups/batch, string sizes, and JSON nesting. Add a write rate limit and idempotency/version controls.

### C3 — Record import is an unbounded sequential database write loop

- **Severity:** High
- **Location:** `POST /api/records/import` in `server/index.ts` (lines 995–1040); caller in `src/App.tsx` (lines 97–111).
- **Problem:** The parser accepts any array that fits the global 10 MB body limit and runs a sequential `INSERT ... ON CONFLICT DO UPDATE` for every record while holding a transaction and pool client. It does not cap record count, validate per-field size/type/shape, or use bulk insert.
- **How it is triggered:** An authenticated admin can post a crafted array directly; client-side spreadsheet validation is not a server control. The normal importer sends every accepted row, then immediately performs `GET /api/records`.
- **Impact:** `N` records cause `N` database round trips and lock a pool connection for the transaction. A relatively small JSON payload can contain many tiny objects, so the 10 MB parser ceiling is not a safe row-count or execution-time limit. Repeated imports amplify database write-ahead log, index work, and response time. The normal flow also adds a full-table read after every import.
- **Evidence:** `for (const record of records) { await client.query(...) }` has no maximum. The only body limit is `express.json({ limit: '10mb' })`.
- **Recommended fix:** Set a conservative server-side record count limit and strict schema/length limits before opening a transaction. Reject invalid input with per-row diagnostics. Use PostgreSQL `COPY` into a staging table or a parameterized set-based upsert in bounded chunks; cap transaction duration and set `statement_timeout`/`lock_timeout`. Make imports asynchronous for larger permitted batches, with one active import per user and a daily quota. Return affected records or a version so the client does not need an unconditional full `GET /api/records`.

### C4 — Authentication endpoint has no brute-force or resource protection

- **Severity:** High
- **Location:** `POST /api/auth/login` in `server/index.ts` (lines 330–385).
- **Problem:** Login deliberately bypasses the authenticated API middleware and has no IP, username/account, or global rate limit. Each plausible login attempts a database lookup and, for an existing account, bcrypt comparison at cost 12.
- **How it is triggered:** An external script can call the route directly; browser CORS is not an access control for non-browser clients.
- **Impact:** Credential stuffing and password guessing are unconstrained; existing-user bcrypt work also permits CPU exhaustion. The route returns one of a few distinct outcomes for invalid credentials versus inactive accounts, which can aid account-state discovery after a correct password is obtained.
- **Evidence:** The global limiter is only mounted at `/api/moodle`; `/api/auth/login` is an explicit unauthenticated exception.
- **Recommended fix:** Apply a distributed limiter before the handler: separate IP and normalized-account buckets, a global login concurrency ceiling, exponential temporary account/IP backoff, and `Retry-After`. Do not permanently lock accounts based on IP-only evidence. Add monitoring/alerting and a CAPTCHA or equivalent challenge only after suspicious behavior. Keep a generic authentication error for all failed sign-ins. Consider a short-lived server-side session or token-revocation version so password resets can terminate existing sessions.

## API call inefficiencies

| Finding | Code path and frequency | Impact | Recommendation |
|---|---|---|---|
| Whole collection autosave | `PrismContactDatabasePage` saves all batches whenever `batches` changes; one state change can issue one full PUT. | Full JSON upload plus delete/reinsert of every batch; stale-snapshot overwrite risk. | C1/C2 remediation: resource-level writes, debounce/coalesce, optimistic concurrency. |
| Enrollment lookup on reactive batch changes | The selected-contact effect calls `getMoodleEnrollmentStatus` whenever `selectedBatch?.records` reference changes, selected id changes, or manual refresh changes. | One browser request fans out to `1 + C` Moodle calls (`C` courses), with up to five in parallel. Selecting a batch after edits can repeat the scan even when emails did not change. | Trigger only from an explicit Refresh button or a debounced, email-set-hashed dependency. Cache course membership data briefly and deduplicate identical in-flight requests. Prefer a Moodle bulk/user-search/report endpoint. |
| Enrollment scan is course-wide | `POST /api/moodle/enrollment-status` first fetches all courses and then fetches enrolled users for each course until all requested emails are found. | A request can scan every course. The 1,000-email input limit does not cap the number of courses or remote response size. | Cap courses/work units, cache course catalogue and per-course enrollment snapshots with a private short TTL, and use a batch lookup service if Moodle supports one. |
| Redundant course catalogue fetching | `/moodle/grades` fetches all courses even though the caller supplies a course id. Every grades call does three Moodle calls; both Scores and Quiz Results first separately fetch courses. | Extra remote call and full course payload per grades sync. Sync All repeats this 11 times. | Remove course lookup from the grades route or cache it server-side. Have the caller use a cached course catalogue for its sync operation. |
| Quiz Sync All repeats expensive reads | `syncAllMoodleResults` loops 11 quizzes. Each iteration requests SCORM interactions and grades concurrently; the SCORM route repeatedly fetches enrolled users and SCORM/SCO metadata for the same course. | At least 67 remote calls before per-user/per-SCO work; much larger with interactions. | Plan a batch sync per course, fetch course/user/SCORM/SCO metadata once, then process all requested quizzes under a bounded job budget. Cache immutable metadata. |
| Scores “Sync all” repeats courses | `handleSyncAll` runs EB, Intro Course, then deadlines. Each subflow calls `getMoodleCourses`; grades are fetched separately by flow. | Three course-catalogue requests and at least four grades HTTP requests for one click (12 downstream calls in grades routes alone). | Build a single sync plan: fetch courses once, fetch one grade report per needed course once, then derive both scores and deadlines locally. |
| Import refreshes complete record list | `handleImportRecords` posts an import then calls `getRecords`. | Large import is followed by a full record-table payload even if the client already has imported rows. | Return the imported/upserted records or a compact version/cursor; update local state from the response. Paginate records for normal reads. |
| Page loads re-download complete JSON collections | Overview, Scores, Statistics, Quiz Results, and Contact Database each load their collection(s) on mount. | Navigation re-fetches full batch JSON (including records/groups/results) because no cache, ETag, or shared query cache exists. | Server pagination/projections and private ETags; a client query cache with invalidation after writes. Do not cache sensitive data in a shared public CDN. |
| Migration effects issue writes | Scores saves every batch whose legacy timestamp was normalized. Statistics saves every migrated statistics batch. | One page load can create N write requests; errors are ignored in the statistics loop. | Migrate once server-side in a versioned migration, or batch the intentional migration behind an admin job. |

The frontend has no automatic retry implementation. It also has no `AbortController` or request timeout; effect cleanup often only prevents a state update, not the underlying network request. The API has no retry logic for Moodle or PostgreSQL. Therefore none of the above calls are currently retry storms, but a user retrying a slow action manually can create overlapping work.

## Rate and usage limit gaps

### Existing control and its limitations

`server/index.ts` keeps `moodleRequests: Map<string, {count, resetAt}>` and permits 20 `/api/moodle` HTTP requests per authenticated user per fixed one-minute window. It sets standard rate-limit headers and returns 429 after the limit.

This is useful but insufficient for expensive work:

- It applies only to Moodle routes; login, health, reads, imports, and all writes are unlimited.
- It counts incoming HTTP requests, not Moodle calls, rows, bytes, records, jobs, or concurrency. One accepted SCORM request can start up to 25,000 track calls.
- It is in memory, so each server process has its own counter and restart resets it. It cannot enforce a deployment-wide quota.
- Expired keys are replaced only when a caller returns; old user keys are not removed, so the map can grow over process lifetime.
- It uses `request.ip` only as a fallback. No `trust proxy` configuration exists. If a reverse proxy is introduced, the effective IP behavior must be deliberately configured and tested rather than assumed.
- It has no in-flight operation limit: twenty slow operations can all keep running after the minute ends.

### Missing hard bounds

| Surface | Confirmed current bound | Missing server-side protection |
|---|---:|---|
| Login | None | IP/account/global rate and concurrent bcrypt limit. |
| `/api/health` | None | Per-IP rate; avoid exposing a DB probe to unlimited anonymous traffic. |
| General authenticated reads/writes | 10 MB parsed JSON globally | Per-user/IP endpoint limits, pagination, response-size cap, database timeout, and concurrency caps. |
| Batch PUT | 10 MB only | Batch/record/group/string/depth caps, write quota, version/idempotency control. |
| Record import | 10 MB only | Max records, schema/field limits, job quota, one active import/user, transaction/time limits. |
| Moodle courses/status/grades | 20 requests/user/min | Shared/global remote limiter, per-endpoint cost limit, response cache, concurrent-operation limit. |
| Moodle enrollment/completions | Emails max 1,000 | Course/user/work-unit cap, result size cap, cache/deduplication. |
| Moodle interactions | Emails max 1,000; jobs max 25,000 after discovery | Preflight cost limit, attempt/SCO/user caps, job duration limit, one active job/user, global downstream concurrency. |

There are no file-upload API endpoints. Spreadsheet and CSV files are parsed in the browser, then transformed into JSON for import; therefore server resource controls must still be applied to the JSON import route. No AI, payment, webhook, OTP/email/SMS, or background-job APIs were found.

## Retry, timeout, and loop assessment

### Confirmed current behavior

- `callMoodle` has `AbortSignal.timeout(60_000)` for each individual Moodle HTTP request.
- No automatic retries were found in client or server code.
- No `setInterval`/polling calls that invoke APIs were found. The overview interval changes a UI carousel only.
- `while` loops that issue Moodle calls increment a shared index and terminate at the finite course/user/job array length. `jobs` also has a 25,000 cap. They are not infinite loops, but their allowed finite work is operationally unsafe.
- No recursive API calls, self-triggered webhooks, job requeues, queues, or cron/background workers were found.

### Reliability risks and required policy

The 60-second remote-call timeout does not create an end-to-end deadline. For example, a bounded-concurrency worker may make many sequential 60-second calls; the Express request has no total deadline and browser cancellation does not abort server work. Database queries have no explicit statement or lock timeout. The generic client `request()` function also has no timeout, abort signal, in-flight deduplication, or 429-aware behavior.

For idempotent Moodle reads, centralize retries in `callMoodle` only after adding an operation deadline. Retry at most **three total attempts** for connection reset/DNS transient errors, 408, 429 (honor `Retry-After`), 502, 503, and 504. Use exponential full-jitter backoff (for example 250 ms base, capped at a few seconds) and stop when the request/job deadline is exhausted. Do not retry 4xx validation/auth/permission errors or Moodle application errors that are known non-transient. Avoid independent browser and server retries.

Do not automatically retry mutation routes. If a client needs safe retry after a timeout, support an `Idempotency-Key` persisted with the actor, route, request hash, and final response. Set explicit body-size, request, database statement, lock, and remote-operation deadlines. On final failure, record a compact job/request failure and return a stable error; do not recursively requeue it.

## Caching and request-deduplication opportunities

No response caching, ETags, cache-control headers, memoization, or in-flight request coalescing were found. Recommendations below require a private server-side cache (Redis in multi-instance deployment) because data contains contacts, enrollment state, grades, and quiz results. Do not put these responses in a public CDN cache.

| Data / operation | Recommended policy | Invalidation and safety |
|---|---|---|
| Moodle course catalogue | Cache-aside, shared private cache, short TTL (for example 5–15 min), single-flight on miss. | Key by Moodle environment/token scope; explicit admin refresh invalidates. Course names/ids are low sensitivity but must not cross environments. |
| Course SCORM metadata and SCOs | Private cache by course+SCORM id, TTL 5–15 min; request coalescing. | Invalidate/refresh after Moodle content change if a signal exists; cap entries and TTL. |
| Enrolled users / enrollment lookup | Short private TTL per course, then locally intersect requested email set. | Key by course and Moodle scope, never a raw shared browser cache; use a short TTL due enrollment changes. Bound entry size. |
| Grade report | Private per-course TTL (roughly 30–120 sec) plus single-flight during one sync plan. | Key must include course and Moodle scope. Do not serve a stale result for a user-triggered “fresh” sync without clearly indicating it. |
| Contact/batch/score/statistics/quiz reads | Private HTTP ETag or version plus client query cache. Use resource projections and pagination. | Invalidate after successful mutation. `Vary`/authorization semantics must prevent cross-user leakage; do not set public cache headers. |
| Identical active sync requests | Durable job idempotency plus distributed lock/single-flight. | Deduplicate only same authorized scope and normalized inputs; return existing job/result safely. |

Each cache needs a maximum entry size/count, TTL, failure behavior, and observability for hit/miss/eviction. A cache stampede lock should expire safely and never cache failed authorization or transient remote errors as a successful result.

## Bot and user abuse assessment

| Attack path | Required privilege | Current maximum frequency / cost | Existing protection | Mitigation |
|---|---|---|---|---|
| Password guessing / credential stuffing against login | None | Unlimited requests; database lookup and bcrypt for valid accounts. | Input presence check only. | Distributed IP+account limits, global concurrency, telemetry, progressive challenge. |
| Anonymous health probing | None | Unlimited DB `SELECT 1` checks. | None. | Network restrict health endpoints where possible; lightweight liveness separate from DB readiness; per-IP rate. |
| SCORM interaction cost exhaustion | Authenticated admin | 20 Moodle-route HTTP requests/min/user; each can begin up to 25,000 track calls. | Auth role; per-process 20/min counter. | C1 controls: durable job, preflight budget, quotas, distributed concurrency and circuit breaker. |
| Enrollment scanning / directory inference | Authenticated admin | Up to every Moodle course per request, repeated by a reactive UI effect. | 20/min Moodle counter; email validation. | Explicit sync, TTL cache/dedupe, work limits, audit logs. Restrict return to the requested boolean result as now. |
| Grade report scraping | Authenticated admin | 20/min Moodle counter; 3 Moodle calls/grade request; all enrolled users' grade items are returned to client before UI filters. | Auth role; counter. | Per-course/user quota; return only requested participants/items server-side; cache; audit export/sync events. |
| Database write exhaustion or lost updates through batches | Authenticated admin | Unlimited; 10 MB body; full delete/reinsert. | Auth role, JSON parser size. | Resource routes, strict schema/caps, write limits, versions, serialized saves. |
| Database write exhaustion through import | Authenticated admin | Unlimited; up to 10 MB and sequential N upserts. | Auth role, JSON parser size. | Count/schema/time limits, queue, bulk database operation, per-user daily quota/concurrency. |
| PII collection scraping through batch/read routes | Any authenticated active user for reads; admin for writes | Unlimited full collection reads; no pagination. | JWT and active-account DB check. | Confirm least-privilege data policy; add pagination/projections, audit logs, read-rate limits, and role/resource scoping if users should not access all datasets. This is a confirmed broad read capability, but whether it violates business authorization requirements cannot be determined from the code alone. |

## Endpoint risk matrix

| Endpoint | Risk | Abuse scenario | Current protection | Recommended protection |
|---|---|---|---|---|
| `POST /api/auth/login` | High | Credential stuffing and bcrypt CPU exhaustion. | Required fields; bcrypt. | Distributed IP/account/global rate limits, concurrency cap, monitoring. |
| `GET /api/health` | Medium | Anonymous database-probe flood. | None. | Network scope, lightweight liveness, IP rate limit. |
| `GET /api/auth/session` | Low | Repeated authenticated DB lookups. | JWT + active-account DB lookup. | General authenticated rate limit; short client cache/session endpoint coalescing. |
| `POST /api/auth/register` | Medium | Superadmin account-creation spam. | Superadmin check; basic validation. | Admin write limit, audit trail, idempotency/unique conflict handling. |
| `POST /api/auth/change-password` | Medium | Account owner forces repeated bcrypt work. | Auth and self-id check. | Per-account/IP rate, session/token version rotation after change. |
| `GET /api/users` | Medium | User-directory scraping by superadmin. | Superadmin check. | Pagination, audit logging, general rate limit. |
| `POST /api/users/:id/reset-password` | High | Privileged reset abuse / bcrypt resource drain. | Superadmin/target checks; min length. | Strict admin rate + audit notification, session revocation, idempotency. |
| `GET /api/moodle/status`, `/courses` | Medium | Repeated third-party calls. | Admin role through middleware; 20/min per-process Moodle limiter. | Shared limit, private TTL cache, circuit breaker. |
| `POST /api/moodle/enrollment-status` | High | Course-wide enumeration and downstream scan. | Admin role, email format/1,000 cap, 20/min limiter. | Explicit sync, cache/deduplication, course/work budget, quotas. |
| `POST /api/moodle/scorm-completions` | High | Up to 1,000 per-user completion calls. | Admin role, email/quiz validation, 20/min limiter, 8 workers. | Lower user cap, job queue, global concurrency, deadline/cost budget/cache. |
| `GET /api/moodle/grades` | High | Repeated full grade-report retrieval. | Admin role, positive course id, 20/min limiter. | Per-course cache, participant/item filtering server-side, quota/concurrency control. |
| `POST /api/moodle/scorm-interactions` | Critical | Up to 25,000 track calls per request; Sync All multiplies it. | Admin role, email cap, late 25,000 job cap, 8 workers, 20/min limiter. | Bounded durable jobs, preflight cost quota, bulk source, cache, shared limiter/circuit breaker. |
| `GET /api/records` | Medium | Full-dataset scraping/repeated DB reads. | Auth. | Pagination/projections, ETag, general read limit. |
| `POST /api/records/import` | High | Large sequential transaction / write exhaustion. | Admin role, 10 MB parser. | C3 controls. |
| `GET /api/batches` | Medium | Full batch JSON/PII scraping. | Auth. | Pagination/projections, ETag, audit/read limit. |
| `PUT /api/batches` | Critical | Full overwrite, database write amplification, lost updates. | Admin role, 10 MB parser. | C2 controls. |
| `DELETE /api/batches/:id` | High | Cascading deletion of linked batches. | Admin role. | Confirmation at UI only; add audit log, version/If-Match, write limit; consider soft delete/recovery. |
| Score/statistics/quiz batch GETs | Medium | Full JSON reads, repeatedly on page mounts. | Auth. | Pagination/projections, ETag/client cache, read limit. |
| Score/statistics/quiz batch POSTs and DELETEs | Medium | Unbounded JSONB writes/repeated mutations. | Admin role; minimal required fields. | Strict schema/size limits, per-resource versions, write quotas/audit log/idempotency. |

## Recommended architecture

1. **Admission control first.** Put a Redis-backed, proxy-aware rate-limit layer in front of Express. Use independent buckets for anonymous IP, authenticated user, account name for login, endpoint class, and global application capacity. Return 429 with `Retry-After`; log decisions without logging passwords/tokens.
2. **Cost-aware Moodle gateway.** All Moodle calls pass through one module that supplies short remote timeouts, bounded retry policy, global concurrency, per-user concurrency, circuit breaker, metrics, and private single-flight caching. Charge endpoints in work units, not only request count.
3. **Bounded async synchronization.** Submit Moodle sync plans to a durable queue. Store requester, normalized parameters, input-data version, predicted cost, progress, started/finished time, and an idempotency key. Enforce one active expensive job per user, a small global remote-call concurrency, daily user quotas, and a hard end-to-end deadline. Make result retention and cancellation explicit.
4. **Resource-oriented persistence.** Replace full collection `PUT /batches` with resource-level APIs. Validate DTOs at the API boundary with explicit maximum object counts, fields, and string lengths. Use bulk database primitives and transactions that have statement/lock timeouts. Add version checks to protect concurrent edits.
5. **Read efficiency.** Add pagination/cursors and fields/projections to records and batch collections. Add private ETags/version responses and a shared client query cache. Invalidate precise resource keys after a successful mutation.
6. **Reliable client behavior.** Give the request client an `AbortSignal`, UI-unmount cancellation, finite deadline, in-flight deduplication for safe GETs, and 429-aware UI. Do not add independent retries for writes. Prevent duplicate clicks and display a job's active state across reloads.
7. **Observability and abuse detection.** Record structured metrics: endpoint status/latency, request bytes, database duration/rows, Moodle calls and status, cache behavior, work units, active jobs, quota denials, and cancellations. Alert on remote error spikes, increasing latency, limiter denials, and job-cost anomalies. Keep an immutable audit log for privileged account, import, delete, and Moodle actions.

## Prioritized action plan

### P0 — Fix immediately

1. Disable or tightly gate “Sync All” and `scorm-interactions` until a preflight work budget, per-user single-flight guard, global Moodle concurrency limit, and end-to-end deadline are in place.
2. Add a shared, distributed rate limiter for login, all write endpoints, and Moodle endpoint classes; add separate login IP/account and global bcrypt concurrency controls.
3. Replace or disable the full-collection `PUT /api/batches` autosave path. Avoid `DELETE FROM contact_batches` for routine edits and add optimistic concurrency.
4. Enforce server-side row/object/field limits on import and JSONB batch writes; move large imports to a bounded job and bulk database operation.
5. Add operation cancellation/deadlines, database statement and lock timeouts, and client-side abort support. Ensure cancellation stops queued/not-yet-started downstream work.

### P1 — Fix next

1. Cache and single-flight Moodle courses, SCORM metadata, enrollment reads, and grade reports in a private bounded cache.
2. Refactor Scores and Quiz Results to build one course-level sync plan, eliminating repeated course and grade reads.
3. Add pagination/projections/ETags to all collection reads; stop returning entire datasets when a page needs a summary.
4. Add durable audit logs and metrics for privileged actions, downstream call count/cost, and limiter decisions.
5. Establish the central bounded retry/circuit-breaker policy for Moodle reads only; never rely on browser/manual retries for resilience.

### P2 — Optimization

1. Introduce a client query cache and invalidate narrowly after mutations.
2. Debounce/coalesce normal resource autosaves and expose clear success/failure state rather than swallowing errors.
3. Migrate legacy timestamps server-side rather than issuing client writes on page load.
4. Review whether all active users should have full read access to every records/batches collection; add per-resource scope if business policy requires it.

## Top 10 fixes by expected impact

1. Convert SCORM synchronization to cost-bounded, queued jobs with global and per-user concurrency limits.
2. Add Redis-backed login, general-write, and Moodle cost-aware rate limits/quotas.
3. Remove full-collection batch overwrite/autosave; use versioned resource-level updates.
4. Cap and bulk-process imports; set database timeouts and one active import per user.
5. Add a total deadline/cancellation model for Moodle operations, not just 60 seconds per downstream call.
6. Cache and deduplicate Moodle course, SCORM, enrollment, and grade reads privately.
7. Make Sync All course-aware so shared metadata and grade reports are fetched once.
8. Add pagination/projections/ETags for records and batch collections.
9. Implement centralized, capped, jittered retries and a circuit breaker for safe Moodle reads only.
10. Instrument downstream call count, bytes, duration, active work, quota denials, and privileged actions; alert on anomalous amplification.
