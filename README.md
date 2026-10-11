# Link Shortener

[Live demo](https://shortener.13-49-44-57.sslip.io) · React / TypeScript / Express / PostgreSQL / Docker / Terraform

Create short links, set expiration and analyse issued redirects. AWS exposes bounded public creation; management stays private through SSH.

![Application flow](docs/diagrams/system.svg)

## Run

Configure a fresh `.env` from `.env.example` with random password/cookie values, then:

```sh
docker compose up --build -d --wait
```

Open http://127.0.0.1:3000. [Native setup and backup](docs/setup.md).

## Explore

- [Tests and k6 load experiments](docs/testing.md)
- [Caching, scaling and improvement plans](docs/improvements.md)
- [Interactive workload illustration](docs/simulations.html) — open locally; no real traffic
- [AWS deployment and architecture diagrams](docs/aws.md)

Capacity at 100, 1,000 and 10,000 concurrent users is **not measured**. The public demo has protective quotas; load tests use an isolated lab.
