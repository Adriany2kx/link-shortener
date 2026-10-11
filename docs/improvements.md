# Measure first, then improve

The inspiration is the supplied video **“How many users can a 12 dollar server actually support?”**: a small Node/PostgreSQL server, a separate k6 generator, staged users, tail-latency criteria, and measured caching changes. Its social-media dataset and reported results do not describe this shortener. The transcript contains ambiguous user counts, so no figures are reproduced as benchmarks. A source URL can be added when available.

Our question: **where does this workload first fail, and does one inexpensive change move that boundary?** Keep the single host until measurements justify more infrastructure.

## Experiments for different user levels

| Concurrent HTTP users | First experiment | AWS change only if evidence requires it |
|---|---|---|
| 100 | Baseline; inspect CPU, pool waits, swap and analytics contention. Compare many slugs with one popular slug. | None initially. Compare a bounded Node slug cache on the same EC2 host; consider more memory only if swapping is the bottleneck. |
| 1,000 | Repeat the same workload with cold/warm Node cache; test invalidation and recording correctness. | Separate PostgreSQL into private RDS if DB/host contention is measured. More API instances/ALB only if one API is the bottleneck. |
| 10,000 | Validate the generator first. Test shared cache, multiple APIs and independent analytics processing one change at a time. | Candidate: CloudFront for static assets, ALB + EC2 Auto Scaling, ElastiCache, private RDS and SQS/worker. Each adds cost and operating work. Sharding is a later measured decision. |

No level is a tested capacity claim. At one request every five seconds, these levels offer approximately 20/200/2,000 requests per second before response time; actual mix and pacing change the result. HTTP VUs do not render the frontend and are not registered or daily-active users.

## Same-server caching comparison

![Baseline, Node cache and proxy-cache experiments](diagrams/cache-experiments.svg)

First cache **slug lookup data inside Node**, with bounded memory, TTL limited by expiry, deletion/disable invalidation and tests for stale entries/stampedes. Redirects still pass through the app and record analytics. No Redis server is necessary for this single-host experiment. This is proposed, not implemented.

The video's move from Node to Nginx is a useful second experiment, not a guaranteed improvement here. Current hosting uses Caddy. A disposable Nginx variant can compare proxy caching; keep server/resources/dataset fixed. Cached 302s skip app recording on hits and can preserve deleted destinations. Start with static assets; do not cache production redirects unless counting and invalidation are redesigned and tested. `Cache-Control: no-store` is currently intentional.

## AWS evolution

![Candidate split-database AWS design](diagrams/aws-split.svg)

The first separation gives PostgreSQL dedicated resources in private RDS, while keeping one application host and an in-process cache. It needs security-group access, connection limits, migration/backup validation and a new cost estimate; it is not deployed.

![Candidate shared-cache and asynchronous AWS design](diagrams/aws-scale.svg)

Multiple API instances need shared quotas and cache invalidation. CloudFront serves static assets, not cached redirects. ElastiCache shares hot lookups; SQS decouples durable analytics work with idempotent events, bounded workers, retries and monitored backlog. Private instances need a reviewed egress/VPC-endpoint path and IAM roles for AWS services. RDS replicas may serve suitable analytics reads, accounting for lag. None of these services is provisioned by current Terraform.

Time partitioning can improve event retention/query pruning within PostgreSQL. **Sharding distributes data across databases**: consider a stable slug-routing map only when primary storage/writes remain limiting. It complicates uniqueness, migrations, cross-shard reporting and recovery, and does not fix one hot slug or contention on the single workspace quota row. User count alone does not justify it.

## Workload illustration and evidence

Open [the interactive workload illustration](simulations.html) locally to select 100/1,000/10,000 users and a hypothetical cache hit ratio. It illustrates request/lookup flow; it sends no traffic and predicts no latency or supported capacity. On GitHub the HTML is source, not a hosted simulation.

Publish baseline -> measured bottleneck -> one change -> repeated result, with saved k6 reports, commands, dataset/cache state, hardware, generator placement, tail latency, recording correctness and costs. **Results: not measured.** Keep theoretical diagrams separate from deployed infrastructure.

Visual structure is inspired by [Arjay's database playground](https://www.arjaythedev.com/databases) and [system evolution](https://www.arjaythedev.com/scale); drawings and experiments here are original. AWS diagrams embed official [AWS architecture icons](https://aws.amazon.com/architecture/icons/) from the July 2026 package (AWS copyright). References: [k6 ramping VUs](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/ramping-vus/), [Redis cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/), [PostgreSQL partitioning](https://www.postgresql.org/docs/16/ddl-partitioning.html).
