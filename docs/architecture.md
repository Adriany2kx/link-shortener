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

The production image includes the compiled React interface and Express API. PostgreSQL stores links, expiration and recorded redirects. Local mode rejects public hostnames; explicit public-demo mode admits only bounded public operations.

## AWS portfolio deployment

Terraform provisions EC2, encrypted storage, an SSH key and security group in the project-selected Stockholm region. Docker Compose runs the app, PostgreSQL and Caddy. See [the AWS runbook](aws.md) for release, access controls and teardown.

```mermaid
flowchart TB
    Visitors[Visitors] --> DNS[Domain DNS]
    DNS -->|HTTPS 443| Proxy
    subgraph AWS[AWS Stockholm]
    subgraph Host[One EC2 t3.micro: 1 GB]
        Proxy[Caddy: TLS and reverse proxy] --> App[Docker: Express + built React]
        App --> Database[(Docker: PostgreSQL)]
        Database --> Disk[Persistent database volume]
        Probe[Health checks and bounded logs] --> App
      end
      Database -. Operator exports backup .-> Backup[Private local backup]
    end
    Code[GitHub repository] --> CI[Actions: tests and image build]
    CI --> Release[Reviewed source release]
    Release -->|SSH upload and Docker build| App
    Operator[Operator] --> Terraform[Terraform: provision infrastructure]
    Terraform --> Host
```

Expose only HTTP/HTTPS for visitors; restrict administrator SSH to the operator IP. Database and internal health/metrics endpoints remain private. Public link creation needs rate limits and expiry; link listing, deletion and analytics require a separate operator access boundary. The existing custom request header is not authentication and must not protect public management routes.

## Why this size

One host keeps the portfolio affordable and demonstrates Linux operations, containers, infrastructure as code, CI, deployment, observability and recovery. It has a single point of failure; backups and a documented rebuild are the recovery strategy. Load tests and deliberate outages run in the isolated lab, not on the public portfolio.

AWS confirms t3.micro is Free-tier eligible in the selected region. The current account has credits and a Free-plan expiry; compute, disk and IPv4 still consume resources. No fixed permanent-free hosting claim is made. Avoid an always-on load balancer, NAT gateway, managed database or Kubernetes for this scale. Keep logs rotated, backups under a retention policy, and images under a registry retention policy. Set AWS budget alerts; alerts are notifications, not a spending cap.

## Deployment boundaries

Public creation has quotas, allowed destinations and 24-hour expiry. Management stays private through SSH. No off-host automatic backups or high availability are configured. Restoration is demonstrated in the isolated local lab; cloud recovery remains to be tested.
