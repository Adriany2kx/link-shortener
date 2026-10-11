# AWS hosting

Live: https://shortener.13-49-44-57.sslip.io. Terraform manages EC2 in Stockholm (`eu-north-1`), the AWS project's selected region. The account remains on its Free plan; compute, disk, IPv4 and transfer consume credits. Credits expire/run out: this is not permanent free hosting.

![Current AWS deployment](diagrams/aws-current.svg)

## Current resources and access

One Ubuntu 24.04 t3.micro, encrypted 16 GB gp3 disk and 2 GB swap; Docker runs Caddy, Express/React and PostgreSQL. CPU credits use standard mode (throttling instead of surplus-credit charges). Existing default VPC; no ALB, RDS, Redis, queue, NAT gateway or static Elastic IP. IMDSv2 is required; no application AWS role/credentials.

SSH is restricted to the operator IPv4 /32. Only 80/443 are public; API/DB host ports bind to loopback. Caddy admits home/assets/redirect GETs and link-creation POSTs. Management, analytics, metrics, health and deletion return 403 publicly. Public links allow five HTTPS destination domains, expire within 24 hours, and have per-IP, global traffic and persistent creation quotas. These are protection limits, not measured capacity.

## Provision and release

Set a non-root AWS profile; copy `infra/aws/terraform.tfvars.example` to an ignored variable file with your IPv4 /32 and SSH public key. Preserve Terraform state securely. `public_web` defaults false: open web ports only after the protected app/proxy are ready.

```powershell
$env:AWS_PROFILE = 'aws-project'
terraform -chdir=infra/aws init
terraform -chdir=infra/aws validate
terraform -chdir=infra/aws test
terraform -chdir=infra/aws plan '-out=aws.tfplan'
terraform -chdir=infra/aws apply aws.tfplan
```

Build `docker build --build-arg VITE_PUBLIC_DEMO=true -t shortener:release .` outside the small host where practical. Deploy the image/source plus a fresh mode-600 `.env`; set `DEMO_HOST` and matching random database/password/cookie values. On the host run `sudo docker compose -f compose.yaml -f deploy/compose.public.yaml up --no-build -d --wait db api proxy`. Check `curl --fail http://127.0.0.1:3000/health` locally. Bootstrap logs: `/var/log/cloud-init-output.log`.

Caddy renews TLS. The temporary sslip.io hostname depends on third-party DNS. EC2's public IP changes on stop/start: update the hostname/origins. For private management use SSH forwarding, stopping any conflicting local listener first: `ssh -i KEY -N -L 127.0.0.1:3000:127.0.0.1:3000 ubuntu@SERVER_IP`. The public image hides management navigation; use a local frontend or private API through the tunnel.

## Recovery, costs and improvements

Container logs rotate at 10 MB x 3. An initial logical backup was copied off-host; automatic off-host backups and production recovery testing remain outstanding. Use the [backup procedure](setup.md) and [isolated recovery drill](testing.md). This is a single point of failure.

Check credits with `aws freetier get-account-plan-state --profile aws-project`. The current Free-plan expiry is 11 April 2027, or earlier if credits run out. No automatic billing upgrade. Before teardown, export/verify needed data; `terraform -chdir=infra/aws destroy` destroys the database disk too. Stopping alone leaves disk charges.

[Improvement diagrams](improvements.md) show candidate RDS/cache/multiple-instance/queue designs. They require measured bottlenecks, new Terraform and a new cost estimate; none is deployed. Current verification: valid HTTPS, creation 201, redirect 302, management 403 and no browser JavaScript errors. Capacity benchmarks: not measured.
