terraform {
  required_version = ">= 1.7, < 2.0"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

provider "aws" { region = "eu-west-2" }

variable "operator_cidr" {
  description = "Your public IPv4 address with /32; only this address may connect over SSH."
  type        = string
  validation {
    condition     = can(cidrnetmask(var.operator_cidr)) && endswith(var.operator_cidr, "/32")
    error_message = "Supply a single IPv4 address with /32."
  }
}

variable "ssh_public_key" {
  description = "An existing OpenSSH public key. Never supply a private key."
  type        = string
  validation {
    condition     = can(regex("^(ssh-ed25519|ssh-rsa) [A-Za-z0-9+/=]+( .*)?$", trimspace(var.ssh_public_key)))
    error_message = "Supply an OpenSSH ed25519 or RSA public key."
  }
}

resource "aws_lightsail_key_pair" "operator" {
  name       = "shortener-operator"
  public_key = trimspace(var.ssh_public_key)
}

resource "aws_lightsail_instance" "app" {
  name              = "shortener-portfolio"
  availability_zone = "eu-west-2a"
  blueprint_id      = "ubuntu_24_04"
  bundle_id         = "micro_3_0"
  key_pair_name     = aws_lightsail_key_pair.operator.name
  user_data         = file("${path.module}/bootstrap.sh")
  tags              = { Project = "link-shortener", ManagedBy = "Terraform" }
}

resource "aws_lightsail_static_ip" "app" { name = "shortener-portfolio" }
resource "aws_lightsail_static_ip_attachment" "app" {
  static_ip_name = aws_lightsail_static_ip.app.name
  instance_name  = aws_lightsail_instance.app.name
}

# Public application ports remain closed until public-route protections exist.
resource "aws_lightsail_instance_public_ports" "app" {
  instance_name = aws_lightsail_instance.app.name
  port_info {
    from_port = 22
    to_port   = 22
    protocol  = "tcp"
    cidrs     = [var.operator_cidr]
  }
}

output "public_ip" { value = aws_lightsail_static_ip.app.ip_address }
