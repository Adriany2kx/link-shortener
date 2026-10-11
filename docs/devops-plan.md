# DevOps demonstration plan

Scope agreed on 11 October 2026: working Docker/CI, Terraform, monitoring, controlled failure, and recovery. Keep the application small; no frontend features or Kubernetes work are included.

## Deliverables

1. Isolated Docker lab managed by Terraform, database volume, and loopback port 18080. Build the same application image, prove health, and preserve the normal local workspace.
2. Health monitor with bounded failure detection and recovery events. Unit-test transitions and malformed/unavailable health responses.
3. Recovery drill: create a fixture, back up its database, stop a lab service, prove an alert, restart, restore the backup into a separate recovery database, and compare restored fixture data. Save machine-readable results and command evidence. Never drop the working application database.
4. CI runs the isolated drill on Linux and uploads the evidence alongside application checks. Hosted execution requires a Git repository and working GitHub authentication.
5. Terraform provisions the local Docker network, volume, database and app. AWS implementation and paid resources are deferred.
6. Document deploy, observe, deliberately fail, recover, destroy, costs, limits, and decisions. Validation and mocked Terraform plans are not real AWS deployment evidence.

## Cloud boundary

User decision: local lab first; defer paid cloud resources. No AWS resources are created by this configuration. See local-lab.md for commands, validation evidence and remaining blockers.
