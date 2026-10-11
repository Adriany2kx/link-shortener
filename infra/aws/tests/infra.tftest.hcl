mock_provider "aws" {}

run "reject_open_ssh" {
  command = plan
  variables {
    operator_cidr  = "0.0.0.0/0"
    ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeTestKeyOnly"
  }
  expect_failures = [var.operator_cidr]
}

variables {
  operator_cidr  = "203.0.113.1/32"
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeTestKeyOnly"
}

run "private_operator_access" {
  command = plan
  assert {
    condition     = length(aws_lightsail_instance_public_ports.app.port_info) == 1 && alltrue([for port in aws_lightsail_instance_public_ports.app.port_info : port.from_port == 22 && port.to_port == 22 && port.cidrs == toset([var.operator_cidr])])
    error_message = "Only the operator's SSH access may be public."
  }
  assert {
    condition     = aws_lightsail_instance.app.bundle_id == "micro_3_0"
    error_message = "Keep the planned 1 GB bundle."
  }
}
