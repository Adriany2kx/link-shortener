# Architecture

## Application today

```mermaid
flowchart LR
    Browser[Browser: React interface] -->|JSON API| API[Express API]
    Visitor[Short link visitor] -->|GET /r/slug| API
    API -->|Prisma queries| DB[(PostgreSQL)]
    API -->|302 Location| Destination[Destination website]
    API -->|After response: best effort| Analytics[Redirect recording]
    Analytics --> DB
    Monitor[Python health monitor] -->|GET /health| API
```

The production image includes the compiled React interface and Express API. PostgreSQL stores links, expiration and recorded redirects. The local API currently rejects public hostnames; the cloud design below is proposed, not deployed.

## Proposed AWS portfolio deployment

Terraform currently provisions the Lightsail host, static IP, Docker bootstrap and operator-only SSH firewall. The public HTTPS proxy, registry release flow and S3 backups below are the target design; they are not provisioned yet. See [the AWS runbook](aws.md) for the current private deployment procedure.

```mermaid
flowchart TB
    Visitors[Visitors] --> DNS[Domain DNS]
    DNS -->|HTTPS 443| Proxy
    subgraph AWS[AWS London: proposed]
      subgraph Lightsail[One Lightsail Linux server: 1 GB]
        Proxy[Caddy: TLS and reverse proxy] --> App[Docker: Express + built React]
        App --> Database[(Docker: PostgreSQL)]
        Database --> Disk[Persistent database volume]
        Probe[Health checks and bounded logs] --> App
      end
      Database -. Scheduled database backup .-> Backup[Private S3 backup bucket]
    end
    Code[GitHub repository] --> CI[Actions: tests and image build]
    CI --> Registry[GHCR: image tagged by commit]
    Registry -->|Pull reviewed release| App
    Operator[Operator] --> Terraform[Terraform: provision infrastructure]
    Terraform --> Lightsail
```

Expose only HTTP/HTTPS for visitors; restrict administrator SSH to the operator IP. Database and internal health/metrics endpoints remain private. Public link creation needs rate limits and expiry; link listing, deletion and analytics require a separate operator access boundary. The existing custom request header is not authentication and must not protect public management routes.

## Why this size

One host keeps the portfolio affordable and demonstrates Linux operations, containers, infrastructure as code, CI, deployment, observability and recovery. It has a single point of failure; backups and a documented rebuild are the recovery strategy. Load tests and deliberate outages run in the isolated lab, not on the public portfolio.

As checked on 11 October 2026, AWS lists public-IPv4 Linux Lightsail bundles at $5/month for 512 MB, $7/month for 1 GB and $12/month for 2 GB. Choose 1 GB as the starting candidate, then measure actual memory; this is not a tested capacity promise. Build images in CI rather than on the small server. Prices exclude taxes, domain registration, backup storage and excess transfer. Do not count temporary credits as permanent savings.

Avoid an always-on load balancer, NAT gateway, managed database or Kubernetes for this scale. Keep logs rotated, backups under a retention policy, and images under a registry retention policy. Set AWS budget alerts; alerts are notifications, not a spending cap.

Source: [AWS Lightsail bundle specifications](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bundles.html).

## Deployment prerequisites

- Agree the public demo behavior and budget.
- Implement HTTPS/public-origin support and separate public routes from operator routes, with behavior tests.
- Prove the Docker build, startup and backup recovery in the local lab.
- Reconnect GitHub, create the repository, and run hosted checks.
- Prepare Terraform for Lightsail and review the exact paid resources before applying. Use a non-root AWS identity.

No cloud resources have been provisioned by this design.
