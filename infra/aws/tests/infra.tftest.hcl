mock_provider "aws" {
  mock_data "aws_subnets" { defaults = { ids = ["subnet-test"] } }
}
variables {
  operator_cidr  = "203.0.113.1/32"
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeTestKeyOnly"
}
run "reject_open_ssh" {
  command = plan
  variables { operator_cidr = "0.0.0.0/0" }
  expect_failures = [var.operator_cidr]
}
run "private_operator_access" {
  command = plan
  assert {
    condition     = length(aws_security_group.app.ingress) == 1 && alltrue([for port in aws_security_group.app.ingress : port.from_port == 22 && length(port.cidr_blocks) == 1 && contains(port.cidr_blocks, var.operator_cidr)])
    error_message = "Only operator SSH is public by default."
  }
  assert {
    condition     = aws_instance.app.instance_type == "t3.micro" && aws_instance.app.root_block_device[0].encrypted
    error_message = "Use the small eligible instance and encrypted storage."
  }
}
run "public_https_only" {
  command = plan
  variables { public_web = true }
  assert {
    condition     = alltrue([for port in aws_security_group.app.ingress : contains([22, 80, 443], port.from_port)]) && length(aws_security_group.app.ingress) == 3
    error_message = "Never expose database or application ports."
  }
}
