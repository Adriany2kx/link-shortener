# Future scaling experiments

The deployed system is one EC2 t3.micro running Caddy, Express, PostgreSQL and a compiled React frontend. It has no Redis cache, distributed analytics queue, read replicas or shards. Its protective quotas are not benchmarks. The following designs are hypotheses to evaluate with the [traffic simulator](load-testing.md); none claims tested capacity.

## Define a user before counting users

Registered users, daily visitors and concurrently active virtual users are different measures. For these experiments, a virtual user has an independent HTTP session, executes a specified journey and pauses between actions. A simple redirect-only workload with one request per user and an average five-second pause would generate approximately 20, 200 or 2,000 requests/second at 100, 1,000 or 10,000 concurrent users, assuming response time is negligible. Actual RPS falls as responses slow; multiple requests per journey change the calculation. Report achieved throughput alongside concurrency, pacing and action mix.

Use visitor-heavy traffic plus a separately paced, low-frequency creator stream. Operator analytics reads form another workload; there are no public user accounts. The global 10-creations/minute policy can reject writes long before the server is CPU-bound. Open arrival-rate experiments can reveal overload that a closed user loop hides when slow responses reduce offered load.

## What to try at each level

| Concurrent users | Candidate design and experiment | Evidence required before accepting it |
|---|---|---|
| 100 | Baseline the single-host lab; profile queries, connection pools and CPU/memory. Compare many links with a hot link. Add a bounded in-process slug cache only if repeated lookups are a bottleneck. Consider more RAM if swapping dominates. | Measured p95/errors/RPS, CPU credits, memory/swap, query plans, connection waits and recording lag. No assumption that the current micro instance passes. |
| 1,000 | If the baseline fails, separate PostgreSQL from application resources; use multiple stateless API instances behind a load balancer and a shared Redis cache. Move analytics into a durable queue/worker if recording contention affects redirects. | Repeat the same workload before/after each change; demonstrate cache hit ratio, database-load reduction, queue lag, recovery and the added recurring cost. Pool limits and shared quotas must remain bounded across instances. |
| 10,000 | First validate the generator, then test horizontally scaled APIs, shared cache and independently scaled analytics workers. Consider read replicas for suitable analytics queries and time partitioning for large event tables. Investigate sharding only if measured primary storage/write limits remain after these changes. | Multiple generators if necessary, reproducible merged results, autoscaling/recovery behavior, backlog drain time, consistency checks and a realistic cost estimate. User count alone never justifies shards. |

These are decision checkpoints, not mandatory migrations. If the simple design passes the stated workload, keep it. A one-hot-link workload can benefit greatly from caching; a write-heavy or mostly cold-link workload may not.

## Caching without changing correctness

Cache slug -> destination plus expiry/availability using cache-aside: check cache, read PostgreSQL on a miss, populate a bounded entry. TTL must not outlive link expiration, and availability must still be checked. Invalidate on deletion/disable; test stale entries, concurrent changes, negative caching, cache failure and stampedes. Redis provides shared entries across API instances; an in-process cache has separate copies and requires coordinated invalidation or an explicitly accepted staleness bound. A TTL alone does not promise immediate deletion.

Keep PostgreSQL authoritative. Cached redirects must still emit analytics for every issued redirect according to the project's counting semantics. Putting the 302 itself in a CDN cache would bypass origin recording on cache hits; do not enable that casually. Static assets can be cached independently. Queue-based recording introduces duplicate-delivery and backlog risks, requiring idempotent event IDs, bounded workers, observable failures and reconciliation.

Source: [Redis cache-aside documentation](https://redis.io/docs/latest/develop/use-cases/cache-aside/).

## Partitioning and sharding are different changes

Partitioning redirect events by UTC date can make retention and date-range analytics cheaper while retaining one PostgreSQL deployment. It does not distribute database CPU or writes across independent servers. Check partition pruning with real query plans and account for indexes, unique constraints and migration/retention operations. [PostgreSQL partitioning documentation](https://www.postgresql.org/docs/16/ddl-partitioning.html)

Sharding would distribute link records across database servers, for example by a stable hash of the slug with an explicit routing map. Links and their per-link events could share a shard; global analytics would require asynchronous aggregation. Preserve global slug uniqueness, route deletes correctly and plan resharding, backups, failure recovery and cross-shard reporting. Hashing spreads different links, but a single popular link still hits one shard; a shared cache/replication is the first experiment for that hot spot. Sharding also does not fix slow SQL, exhausted application pools or serialisation on the single workspace quota row.

## Portfolio evidence to publish

Publish a named baseline, a demonstrated bottleneck, one change and the same repeated test afterward. Include commands, workload mix/pacing, dataset/cache state, hardware/software versions, threshold definitions, duration, generator resource use, graphs/tables and costs. Keep fixtures and secrets private. Show rejected hypotheses as trade-offs where useful. Leave result fields labelled **not measured** until supported by saved reports; theoretical user levels and a diagram are not proof of capacity.
