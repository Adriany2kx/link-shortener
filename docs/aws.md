# AWS provisioning and deployment

Terraform under `infra/aws` creates one Ubuntu 24.04 Lightsail instance in London, imports your public SSH key, attaches a static IPv4 address, and restricts SSH to your IPv4 /32. Bootstrap installs Docker and Compose, enables the daemon and bounds container logs. Application ports are closed. No database or application credentials are embedded in Terraform.

The selected `micro_3_0` bundle is $7/month before tax, confirmed with the Lightsail API on 11 October 2026. This is the proposed starting size, not an approved monthly spending limit. No resources have been applied. Domain registration, snapshots, off-host backups and excess transfer would add costs; none are provisioned here. Use a non-root AWS profile before applying.

## Validate without creating resources

```powershell
terraform -chdir=infra/aws init
terraform -chdir=infra/aws fmt -check -recursive
terraform -chdir=infra/aws validate
terraform -chdir=infra/aws test
```

The tests mock AWS and check that only operator SSH is allowed. They do not prove bootstrap, deployment or AWS availability.

## Review a real plan

Copy `infra/aws/terraform.tfvars.example` to `infra/aws/terraform.tfvars`. Replace the IP with your public IPv4 /32 and provide an existing OpenSSH public key. Keep the corresponding private key outside this repository. State, plans and personal variable files are ignored; preserve state securely so Terraform can track and remove the infrastructure.

```powershell
$env:AWS_PROFILE = 'your-non-root-profile'
terraform -chdir=infra/aws plan -out=aws.tfplan
# Only after reviewing costs and the exact plan:
terraform -chdir=infra/aws apply aws.tfplan
terraform -chdir=infra/aws output -raw public_ip
```

Check `/var/log/cloud-init-output.log` on the server for successful bootstrap. Update `operator_cidr` and apply again if your public IP changes. Terraform validation does not execute the bootstrap script.

## Deploy privately

Build the image on a machine with a working Docker engine, not on the small AWS instance. Create a release directory containing `compose.yaml`, a Docker override and a new server-specific `.env`. Never copy a database directory or your development `.env` to AWS.

```powershell
docker build --platform linux/amd64 -t shortener:release .
New-Item -ItemType Directory -Force backups
docker save -o backups/shortener-image.tar shortener:release
```

Create `compose.release.yaml` in the release directory:

```yaml
services:
  api:
    image: shortener:release
```

Use the variables in `.env.example`, fresh random password/cookie values, matching DATABASE_URL and POSTGRES_PASSWORD, and local origins `http://127.0.0.1:3000`. Upload the image and release files with `scp` using your SSH key to `/opt/shortener` on the Terraform output IP. On the server:

```bash
cd /opt/shortener
chmod 600 .env
sudo docker load -i shortener-image.tar
sudo docker compose -f compose.yaml -f compose.release.yaml up --no-build -d --wait db api
curl --fail http://127.0.0.1:3000/health
```

For operator-only testing, forward local port 3000 over SSH; stop your local app first if it uses that port:

```bash
ssh -i /path/to/private-key -N -L 127.0.0.1:3000:127.0.0.1:3000 ubuntu@SERVER_IP
```

Open http://127.0.0.1:3000. This authenticated operator tunnel is private access, not a public demo. Never publish the app/database ports directly or share this tunnel.

## Public portfolio release gate

Before opening HTTPS, implement public HTTPS-origin support, bounded public creation, mandatory short expiry, destination restrictions, and an operator-only boundary for listing/deletion/analytics/metrics. Add TLS termination and a domain, then update the Terraform firewall and architecture together. The current request header is not authentication. Public release remains pending these changes and cost agreement.

## Recovery and teardown

Use the [operations backup procedure](operations.md) before releases; store backups off-host before treating the host as durable. Replacing or destroying the instance loses its local database volume. For now, do not store irreplaceable data there. Keep prior image releases for rollback; database migrations need their own recovery plan.

```powershell
terraform -chdir=infra/aws plan -destroy
# Destructive: first export and verify any data you need.
terraform -chdir=infra/aws destroy
```

Stopping an instance is not a reliable way to stop Lightsail billing. Destroy the resources when finished, after preserving data. This is a single-host demonstration with no high availability.

References: [Lightsail billing](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html), [Terraform Lightsail firewall](https://registry.terraform.io/providers/hashicorp/aws/latest/docs/resources/lightsail_instance_public_ports).
