# Local operations demonstration

No AWS resources or credentials are used. Infrastructure is a Docker network, persistent PostgreSQL volume, and two containers managed by Terraform. Database ports are unpublished; the app binds to `127.0.0.1:18080`. Existing native development services are untouched.

## Provision and deploy

Prerequisites: working Docker Desktop/Linux engine, Terraform >=1.6, Python 3. On this Windows workspace Terraform is at `.local/tools/terraform/terraform.exe`.

```powershell
# On Windows select the Docker Desktop engine explicitly for Terraform.
$env:DOCKER_HOST = 'npipe:////./pipe/dockerDesktopLinuxEngine'
terraform -chdir=infra/local init
terraform -chdir=infra/local plan -out=lab.tfplan
terraform -chdir=infra/local apply lab.tfplan
python ops/monitor.py --samples 60
python ops/drill.py
```

On Linux omit the DOCKER_HOST assignment. Open http://127.0.0.1:18080. Image builds, migrations and database health must succeed before the app becomes healthy.

## Failure and recovery

The drill verifies container names, lab network and database identity before acting. It creates a link, saves a PostgreSQL custom-format backup, stops only the lab app, checks three consecutive failed probes produce one ALERT, restarts the app in a `finally` block and waits for RECOVERED. It restores into a new recovery database and compares every saved link row. Backups and JSON results are stored in `.local/lab/`; they are private, ignored artifacts.

Do not use the lab concurrently during a drill: link writes between backup and comparison invalidate the comparison. The drill checks link restoration; it does not yet demonstrate a recovered app connected to the restored database or verify redirect analytics. Do not claim those as tested.

```powershell
docker logs shortener-lab-app
docker inspect shortener-lab-app
terraform -chdir=infra/local plan
# Remove lab containers, network AND its persistent database volume only when finished:
terraform -chdir=infra/local destroy
```

Local cost: no cloud charges; laptop resources and electricity only. This is a single-host lab, with deliberately public development-only credentials, no high availability and no remote access. Never reuse this configuration for public deployment. Terraform state contains configuration: keep it ignored. The provider lock file belongs in source control. Rebuild the image when application source changes; Docker build context alone is not an automatic Terraform source-change trigger.

## Evidence and current limits

Terraform initialization and schema validation passed locally with Terraform 1.16.5 and Docker provider 3.9.0. Monitor transition tests pass. Docker Desktop currently fails startup on inaccessible stale Unix sockets; a complete apply/drill has not run. The initial Linux GitHub Actions run passed application checks and the full Terraform provision/outage/restart/restore/destroy drill. AWS host provisioning is documented separately in aws.md; no AWS resources have been applied.

Reference: [Terraform Docker provider](https://registry.terraform.io/providers/kreuzwerker/docker/latest/docs).
