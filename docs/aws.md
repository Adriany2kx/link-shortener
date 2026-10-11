# AWS deployment

The application uses Terraform-managed EC2 in Stockholm (`eu-north-1`). The project account permits deployment in this selected region. It remains on the Free plan; usage consumes available credits and is not permanently free.

Live demo: https://shortener.13-49-44-57.sslip.io. Verified on 11 October 2026: valid HTTPS, Chromium link creation (201), redirect (302), public management/analytics/metrics/health/deletion blocked (403), and no browser JavaScript errors. The public image shows only Home. API tests: 29 passed; browser suite: 5 passed, one optional local integration check skipped; Terraform tests: 3 passed. The deployed revision passed GitHub CI.

## Infrastructure

- Ubuntu 24.04, `t3.micro` (AWS reports Free-tier eligible), encrypted 16 GB gp3 disk and 2 GB swap.
- Standard CPU credits prevent surplus CPU-credit billing; sustained load can throttle.
- Existing default VPC/subnet, public IPv4, no NAT gateway, load balancer, managed database or Elastic IP.
- SSH restricted to the operator IPv4 /32. Only HTTP/HTTPS are opened for the public website; API and PostgreSQL bind to loopback on the host.
- IMDSv2 required. No application AWS credentials or instance role. Bootstrap contains no secrets.

## Terraform

```powershell
$env:AWS_PROFILE = 'aws-project'
terraform -chdir=infra/aws init
terraform -chdir=infra/aws fmt -check -recursive
terraform -chdir=infra/aws validate
terraform -chdir=infra/aws test
terraform -chdir=infra/aws plan -out=aws.tfplan
terraform -chdir=infra/aws apply aws.tfplan
terraform -chdir=infra/aws output -raw public_ip
```

Copy `terraform.tfvars.example` to an ignored variable file and provide your IPv4 /32 and SSH public key. `public_web` defaults to false; enable it only after the protected app and Caddy are running. State, saved plans, secrets and deployment keys remain ignored. Preserve state securely: it is required for teardown.

## Release

Build with `docker build --build-arg VITE_PUBLIC_DEMO=true -t shortener:release .`. Prefer building outside EC2; the initial deployment can build on the host using swap. Upload only source/release files and a fresh `.env`, never development databases or existing local secrets. Keep `.env` mode 600. Set `DEMO_HOST` to the HTTPS hostname, `PUBLIC_DEMO=true`, and fresh matching database/password and cookie-secret values from `.env.example`.

```bash
cd /opt/shortener
sudo docker compose -f compose.yaml -f deploy/compose.public.yaml up --no-build -d --wait db api proxy
curl --fail http://127.0.0.1:3000/health
```

Caddy issues and renews TLS certificates. The temporary hostname uses sslip.io DNS, so it depends on a third-party DNS service. An ordinary domain can replace it later. The EC2 public IP changes after stop/start; update `DEMO_HOST`, origins and certificate configuration when that happens.

## Public access controls

Public visitors see only Home and can create links and follow redirects. Caddy admits only GET/HEAD for `/`, `/assets/*`, `/r/*` and POST `/api/links`. It overwrites Host and visitor-IP headers. The API also rejects management routes for the public hostname. Database/API ports remain unpublished to the internet.

Limits: 3 creation attempts per IP/hour; 120 public requests per minute globally; 10 successful creations per minute, 100 creations per rolling 24 hours, 100 active links and 1,000 retained links. Public creations require HTTPS destinations on example.org, example.com, github.com, en.wikipedia.org or docs.aws.amazon.com and expire within 24 hours. Per-IP/request limits are process-local and reset on restart; quotas persist in PostgreSQL. Shared IPs share a limit. These controls contain demo usage but are not a guarantee against malicious content on an allowed domain or network charges.

For private management, use SSH port forwarding to loopback port 3000. Use a local frontend build without VITE_PUBLIC_DEMO to access the complete interface, or call private API routes through the authenticated tunnel. The public image deliberately hides management navigation.

```bash
ssh -i /path/to/private-key -N -L 127.0.0.1:3000:127.0.0.1:3000 ubuntu@SERVER_IP
```

## Cost, recovery and teardown

Compute, EBS, public IPv4 and transfer consume credits. No purchased domain or off-host backup service is provisioned. Check credit balance with `aws freetier get-account-plan-state --profile aws-project`. Do not upgrade billing automatically. The Free plan expires on 11 April 2027 for the current account; available credits can run out sooner.

The initial host is a single point of failure. Container logs rotate at 10 MB x 3 files. Save logical PostgreSQL backups outside the host using the [operations procedure](operations.md). Destroying the instance destroys its database disk; back up and verify any data first. The isolated [local drill](local-lab.md) demonstrates restoration; it is not a production recovery test.

```powershell
terraform -chdir=infra/aws plan -destroy
# After exporting and checking required data:
terraform -chdir=infra/aws destroy
```

Stopping the instance leaves billable disk storage. Destroying the managed resources removes the instance, disk, security group and SSH-key registration. Keep an eye on usage even while credits cover it.
