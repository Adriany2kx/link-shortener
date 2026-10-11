# Testing with k6

Use **k6** for staged HTTP users, pacing, thresholds and repeatable reports. Locust is a good Python alternative; JMeter suits GUI-driven plans. This repository maintains one k6 scenario.

## Unit, browser and recovery checks

```powershell
docker compose --profile test up -d --wait test-db
$env:DATABASE_URL = 'postgresql://shortener:test-only-password@localhost:55433/shortener_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm exec -w apps/api -- prisma migrate deploy
npm test
npm run typecheck
npm run test:web
```

Install Chromium with `npm exec -w apps/web -- playwright install chromium` first. API tests refuse any database other than `shortener_test`. The optional real-browser integration check needs `LIVE_API=1` and the local API running; it creates and soft-deletes its own fixture.

The isolated Terraform Docker lab uses its own volume and loopback port 18080:

```powershell
# Windows Docker Desktop only:
$env:DOCKER_HOST = 'npipe:////./pipe/dockerDesktopLinuxEngine'
terraform -chdir=infra/local init
terraform -chdir=infra/local apply
python ops/drill.py
python ops/monitor.py --samples 60
```

The drill backs up the lab DB, stops/restarts only the lab API, checks ALERT/RECOVERED, restores into a new database and compares saved link rows. It does not verify a restored application or all analytics. Evidence stays in ignored `.local/lab/`. `terraform -chdir=infra/local destroy` removes this lab **and its data**; preserve needed evidence first.

## Run the load experiment

Install [official k6](https://grafana.com/docs/k6/latest/set-up/install-k6/). Run the generator separately from the server. The checked-in scenario accepts **isolated loopback labs only**; never run it against the public portfolio or ordinary development records. A separate generator VM can use an SSH tunnel to a dedicated test server; account for tunnel overhead. Paid lab provisioning is a separate decision.

```powershell
New-Item -ItemType Directory -Force tests/load/results
k6 run --summary-export tests/load/results/baseline.json tests/load/redirects.js
# Hold a candidate level, then ramp down. Increase only after smaller levels pass:
$env:STAGES = '100,100,0'
$env:STAGE_SECONDS = '60'
k6 run --summary-export tests/load/results/users-100.json tests/load/redirects.js
```

Default discovery stages: 10, 50, 100, 200, 0 users, 30 seconds each. Each visitor requests a short link, verifies a 302 **without following Location**, then waits 2–5 seconds. Setup creates one 30-minute fixture; teardown soft-deletes only that fixture. This is a hot-link experiment. `SLUGS=code1,code2,...` samples a pre-seeded inventory instead; supplied links are never deleted. Prepare representative datasets outside measurement and record their size.

`BASE_URL` defaults to http://127.0.0.1:18080. `MAX_REQUESTS` defaults to 50,000: configuration is rejected when a conservative request bound exceeds it. Stages allow up to 10,000 VUs and 10 minutes total; support in a script is **not proof that your generator or server handles that load**. For 1,000/10,000, set an explicit reviewed request budget and validate generator CPU, memory, connections and network first. Example hold profile: `STAGES=1000,1000,0`; repeat separately at each candidate level. No high-load run has been performed.

Proposed pass criteria: redirect p95 <300 ms, p99 <1 second, failed redirects <1%. The script fails on quota responses; distinguish those from saturation. Public protection allows only 120 requests/minute. Local creation also has global workspace quotas: creator-heavy write tests need a separate reviewed experiment. Only redirect traffic is measured by this scenario; setup/cleanup are control requests.

Record successful RPS, p95/p99, failure rate, server CPU/credits, memory/swap, DB query/connection waits, analytics lag and generator resources. Repeat steady stages near the boundary; a combined ramp summary cannot establish capacity at a particular stage. Compare the same dataset, pacing, duration and machine after each change. Do not convert concurrency into daily users without real usage data.

`node tests/load/verify.cjs` runs k6 against a disposable HTTP stub, checking guardrails, creation, redirects and cleanup. CI also runs a one-user k6 smoke against the real isolated Docker API before the recovery drill. These validate integration, not server capacity. Results are ignored by Git. [Improvement experiments](improvements.md) explain the next comparisons.
