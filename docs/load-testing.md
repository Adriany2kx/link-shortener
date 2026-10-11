# Traffic simulator integration

Shortener repository: https://github.com/Adriany2kx/link-shortener. Generator workspace: `C:/Users/adria/projects/traffic project`, entry point `tools/traffic/traffic.py`. The generator runs separately from the shortener and never follows redirects to third-party destinations.

## Targets and boundaries

Use the isolated [Terraform Docker lab](local-lab.md), `http://127.0.0.1:18080`, for integration and initial load tests. Local development on port 3000 has real portfolio records; do not clear it or treat it as disposable. AWS capacity experiments need a separate temporary test deployment and database, a reviewed duration/request budget, and teardown instructions.

The public portfolio is `https://shortener.13-49-44-57.sslip.io`. It permits only bounded creation and redirects. Listing, deletion, statistics, `/health` and metrics return 403 publicly. Its 120-request/minute cap, 3 creation attempts/IP/hour and persistent creation quotas intentionally prevent saturation testing. A 429 means a protection worked, not that the server reached capacity. Do not disable protections or run 100/1,000/10,000-user tests on the live demo. A public smoke check may use at most 10 requests, no writes by default, and stop on 429/403. This document does not authorize a paid cloud test.

## Current local API contract

There is one workspace and no bearer-token login, `/api/me` or administrator API. Local writes require `X-Workspace-Request: 1`; this is a browser request guard, not authentication. Do not send an arbitrary Origin header. Native local listeners require localhost/127.0.0.1 Host headers. Only the explicitly configured public-demo hostname is accepted remotely in demo mode.

| Request | Expected behavior |
|---|---|
| GET `/health` | 200 `{ "status": "ok" }`; 503 if the database is unavailable |
| POST `/api/links` | JSON `{ "originalUrl": "https://example.org", "expiresAt": "optional ISO datetime" }`; 201 link object |
| GET `/api/links?limit=100&offset=0` | JSON `{ "links": [...], "total": number }`; pagination required |
| GET `/r/:slug` | 302 with Location equal to the fixture destination; do not follow it |
| GET `/api/links/:id/stats` | Totals including `redirects`, `cookieRedirects`, `dailyUniqueBrowserSum`, plus timeline/breakdowns |
| GET `/api/metrics` | Process counters and uptime; `/api/admin/metrics` does not exist |
| DELETE `/api/links/:id` | 204; link then returns 404, with history retained |

Creation returns `id`, `slug`, `originalUrl`, `createdAt`, nullable `expiresAt`/`deletedAt`, `disabled`, and `shortUrl`. Treat unknown response fields as optional; validate required values. Expired redirects return 410; missing/deleted/disabled redirects return 404. Bodies are limited to 8 KiB.

Metrics: `requests`, `errors`, `redirectsIssued`, `analyticsRecordingErrors`, `countryLookupErrors`, `uptimeSeconds`, `pendingAnalytics`. They reset with the process, cover control requests too, and are process-local. Do not compare deltas across restarts or claim aggregate fleet telemetry. Expected HTTP errors do not necessarily increment `errors`.

Default local creation limits are 10 links/minute and 100 active links for the entire workspace. Multiple virtual users do not obtain separate quotas. Public-demo mode adds HTTPS destination restrictions, expiry within 24 hours, 100 creations/rolling 24 hours and 1,000 retained links. There is no general quota-bypass setting. Separate a protection test from a database-write-capacity test; the latter needs a deliberate lab-only backend change, not silent simulator bypasses.

## Required simulator changes

1. Add a current single-workspace adapter, preserving generic HTTP journeys and existing adapters. Remove Auth0/profile/admin assumptions only from this adapter. Use the workspace header for writes and `/api/metrics` for telemetry.
2. Prepare a bounded fixture inventory outside measurement; capture returned IDs/slugs dynamically. Delete only fixtures owned by this run. Soft deletion preserves history, so cleanup is not a database reset.
3. Measure redirects with manual redirect handling, independent cookie jars and explicit returning-browser priming. Report preparation, warm-up, control/telemetry, priming, measurement and cleanup traffic separately.
4. Report per-operation p50/p95/p99, achieved successful RPS, timeouts, unexpected failures, expected quota rejections, completed journeys, observed server metrics and generator CPU/memory. Do not count uncompleted or skipped actions as successes.
5. Keep 100 users as an initial experiment, with smaller stages first. The current CLI restricts stages to 1..500. Do not merely remove the bound for 1,000/10,000 users: validate an async/bounded connection model, file-descriptor/socket limits and generator saturation first. Distributed generation may be necessary; retain global request budgets and merge compatible latency observations rather than averaging percentiles.
6. Preserve origin/credential/report redaction and loopback-first defaults. No fault injection, cloud provisioning, private credentials or public stress runs are required to integrate the API.

## Capacity evidence

Capacity is the highest **measured sustained load** meeting explicit per-operation latency and unexpected-error thresholds for a named workload, dataset and environment. Initial experimental targets: redirect p95 <=300 ms, unexpected failures <1%; separately report successful RPS and quota rejections. These are proposed acceptance criteria, not measured results.

Use redirect-only tests first: many ordinary links versus one hot link, cold versus warm caches, then a paced mixed creator/visitor/operator workload. Run repeated boundary stages and a sustained test; capture instance size, CPU-credit balance, memory/swap, disk, database connection/query behavior and generator placement. A same-laptop run is useful functional evidence but shares resources. Statistics recording is best effort after the 302: drain pending work before comparisons and report missing recordings separately from HTTP errors.

No 100/1,000/10,000-user capacity measurements have been produced for this application. See [future scaling experiments](scaling.md).
