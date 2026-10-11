terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    docker = { source = "kreuzwerker/docker", version = "~> 3.6" }
  }
}
provider "docker" {}
resource "docker_network" "lab" { name = "shortener-lab" }
resource "docker_volume" "db" { name = "shortener-lab-db" }
resource "docker_image" "postgres" { name = "postgres:16-alpine" }
resource "docker_image" "app" {
  name = "shortener:lab"
  build { context = abspath("${path.module}/../..") }
}
resource "docker_container" "db" {
  name  = "shortener-lab-db"
  image = docker_image.postgres.image_id
  env   = ["POSTGRES_DB=shortener_lab", "POSTGRES_USER=shortener", "POSTGRES_PASSWORD=local-lab-only"]
  networks_advanced { name = docker_network.lab.name }
  volumes {
    volume_name    = docker_volume.db.name
    container_path = "/var/lib/postgresql/data"
  }
  healthcheck {
    test     = ["CMD-SHELL", "pg_isready -U shortener -d shortener_lab"]
    interval = "2s"
    retries  = 30
  }
  wait = true
}
resource "docker_container" "app" {
  name       = "shortener-lab-app"
  image      = docker_image.app.image_id
  depends_on = [docker_container.db]
  networks_advanced { name = docker_network.lab.name }
  env = ["DATABASE_URL=postgresql://shortener:local-lab-only@shortener-lab-db:5432/shortener_lab", "COOKIE_SECRET=local-lab-cookie-secret-at-least-32-characters", "BIND_HOST=0.0.0.0", "NODE_ENV=production", "PUBLIC_BASE_URL=http://127.0.0.1:18080", "WEB_ORIGIN=http://127.0.0.1:18080"]
  ports {
    internal = 3000
    external = 18080
    ip       = "127.0.0.1"
  }
  healthcheck {
    test     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
    interval = "5s"
    retries  = 30
  }
  wait = true
}
