# Traffic simulation and monitoring handoff

Updated 11 October 2026: the creator simplified the application to one local workspace with no authentication. This document replaces the previous Auth0/multi-account handoff. Build a separate Python CLI under tools/traffic or in a separate repository; frontend and backend work remain owned by the shortener implementation.

## Read first

[README](../README.md) describes current setup and endpoints. [Design](backend-design.md), [frontend plan](frontend-plan.md), [verification](verification.md), and [operations](operations.md) establish current scope and limits. Confirm current routes in ../apps/api/src/app.ts and metrics/aggregation behavior in ../apps/api/src/analytics.ts before integration.

## Target and access

Start with an explicit localhost target. API and frontend bind to loopback. The native PostgreSQL runtime or Docker can provide persistent local storage. Docker Desktop previously failed during startup; native PostgreSQL is available through npm run db:local. Do not assume AWS resources or a remotely reachable server exist.

There are no accounts, login pages, tokens, Auth0 claims, /api/me, or /api/admin routes. All API data belongs to one workspace. POST and DELETE require X-Workspace-Request: 1. Requests reject non-local Host headers and unexpected browser Origin headers. Ordinary CLI clients need no Origin header; do not spoof headers to enable remote access. Use /health for readiness and /api/metrics for operational counters.

Remote load generation or AWS deployment requires a new access/deployment decision because the current workspace has no authentication. Do not provision paid resources or expose the API through a tunnel as part of building the tool.

## API contract

| Request | Expected success | Purpose |
|---|---|---|
| GET /health | 200 status ok | Database readiness; 503 means unavailable |
| POST /api/links | 201 JSON | Create originalUrl and optional ISO expiresAt; returns id, slug, shortUrl |
| GET /api/links | 200 links,total,offset,limit | Shared link listing, including retained history |
| GET /r/:slug | 302 Location | Main visitor workload; disable redirect following |
| GET /api/links/:id/stats | 200 JSON | Per-link aggregate analysis |
| GET /api/analytics | 200 JSON | Workspace aggregate analysis |
| GET /api/analytics/export | 200 CSV | Daily export |
| DELETE /api/links/:id | 204 | Soft-delete run-owned fixtures |
| GET /api/metrics | 200 JSON | Per-process monitoring |

Errors use error.code and error.message. Invalid input is 400; local-boundary/write-header rejection is 403; missing/deleted/disabled links are 404; expired redirects are 410; active-link limit is 409; creation throttling is 429 with Retry-After: 60; oversized bodies are 413. Classify unexpected statuses, transport errors, and timeouts separately from deliberate fault scenarios.

The whole workspace permits ten creations per minute and 100 active links. All simulated visitors share that creation quota. Deletion does not reset the minute window, erase history, or permit code reuse. Prepare links before capacity measurements, reuse them for redirect traffic, and report creation throttling separately. Destinations are fixed. Validate Location without following it; a destination on example.org is sufficient and must not receive test traffic.

## Implementation sequence

1. Preflight target URL and /health, then one prepared redirect with following disabled. Finish when success and unavailable-target cases are tested.
2. Independent cookie jars for visitors, repeatable device/browser User-Agent profiles, optional Referer, and configurable pauses. Finish when independent sessions cannot share cookies accidentally.
3. Redirect-only capacity and separate mixed create/open/stats scenarios, bounded concurrency, duration/request budgets, timeouts, deterministic seed, and cancellation. Finish when quota outcomes are labelled and partial runs save results.
4. Monitoring and reports: JSON/CSV results and terminal summary with reproducible configuration, latency/throughput/error results, counter deltas, and analytics reconciliation.
5. Remote/AWS execution is deferred until a separate approved access model and deployment exist. Any eventual generator should run separately from the server to avoid competing for resources.

Use Python standard-library argument parsing and the smallest appropriate HTTP client. Test scheduling, cookie isolation, response classification, report calculations, and cancellation using a deterministic local stub and a real API smoke run. The tool requires no identity-provider credentials.

## Visitor meaning and geography

Visitors are independent simulated browser sessions, not separate registered accounts. Give each its own cookie jar. The API sets a random UUID visitor cookie on first redirect, HttpOnly, SameSite=Lax, path /r. Only existing valid cookies contribute to daily browser estimates; the first cookie-setting request still counts as a redirect. Test returning-cookie and cookie-blocking profiles separately.

User-Agent and Referer test derived browser/device/referrer categories, not rendering engines or real hardware. Only referrer hostname is retained. Country comes from the network IP; private/reserved and IPv6 addresses report unknown. Invented location headers and User-Agent strings cannot create geographic traffic.

## Monitoring semantics

/api/metrics exposes requests, errors, redirectsIssued, analyticsRecordingErrors, countryLookupErrors, uptimeSeconds, and pendingAnalytics. Counters are per process and reset on restart. Probe requests increase requests. errors counts the generic internal-error handler, not every HTTP failure or client timeout. Detect counter decreases/restarts, and keep workload status counts authoritative.

Request logs include method, status, durationMs, and request ID but no route label, token, IP, or destination. Capture X-Request-Id for correlation. CPU/RAM, database connections, and host metrics are not already exposed; optional telemetry must be explicitly labelled available or unavailable.

## Analytics reconciliation

Analytics start after the response finishes. Recording is best effort, with transactional event/aggregate updates. Stop traffic and poll with a bounded settling deadline before comparing run-owned link pre/post totals. Report unresolved differences and recording errors; a received 302 is not proof of destination arrival or a durable event.

Date queries use UTC from/to dates, exclusive to, maximum 366 days. Include both dates if a run crosses midnight. Response fields: totals.redirects, totals.cookieRedirects, totals.dailyUniqueBrowserSum, cookieCoverage, previous, timeline, topLinks, breakdowns, and notes. Daily browser sums are not distinct people across links or dates. Detail/hash retention is 90 UTC days; aggregates remain. There is no raw visitor-events endpoint.

## Capacity and report requirements

Capacity is the highest sustained tested stage meeting explicit latency and unexpected-error thresholds. Proposed starting thresholds are p95 <= 300ms and unexpected failures <= 1%, configurable and recorded; they are not validated product guarantees. Begin with a smoke run and stages such as 1, 5, 10, 25, and 50 visitors. Label warm-up/cooldown and report the duration at each stage.

State closed-loop versus fixed-arrival scheduling. Closed-loop visitors send fewer requests when the server slows; concurrency alone is not a requests/second target. If using fixed arrivals, count scheduled, dispatched, missed, and completed requests. Detect generator saturation where possible.

Record UTC timestamps, target origin, workload mix, seed, visitor count, pauses, stages, timeouts, thresholds, and known server/generator hardware and versions. Per endpoint/stage report attempts, completions, expected successes, unexpected failures, intentional fault/quota outcomes, timeouts, achieved throughput, latency sample count, median/p95/p99, and threshold result. State how failed/timed-out requests enter latency statistics. Include counter deltas, pending-write settling, analytics deltas, cookie coverage, and discrepancies.

Keep reports and run-owned fixtures separate from live user links and synthetic demo data. Cleanup only fixtures created by this run. Preserve partial reports on cancellation. Never imply remote capacity, real device rendering, or verified cloud deployment from local tests.
