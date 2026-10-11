"""Run only against the isolated Terraform lab. Preserve its backup and JSON evidence."""
import json
import subprocess
import time
import urllib.request
from pathlib import Path
from monitor import probe, transition

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".local" / "lab"


def docker(*args):
    return subprocess.run(["docker", *args], check=True, capture_output=True, timeout=120).stdout


def run():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    # Fixed names plus database identity prevent accidentally stopping the normal workspace.
    for name in ("shortener-lab-app", "shortener-lab-db"):
        info = json.loads(docker("inspect", name))[0]
        if "shortener-lab" not in info["NetworkSettings"]["Networks"]:
            raise RuntimeError("Refusing to operate outside the lab network")
    env = json.loads(docker("inspect", "shortener-lab-db"))[0]["Config"]["Env"]
    if "POSTGRES_DB=shortener_lab" not in env:
        raise RuntimeError("Refusing to operate on a non-lab database")
    if not probe("http://127.0.0.1:18080")["healthy"]:
        raise RuntimeError("Lab must be healthy before the drill")
    request = urllib.request.Request("http://127.0.0.1:18080/api/links", data=json.dumps({"originalUrl": "https://example.org/recovery-drill"}).encode(), headers={"Content-Type": "application/json", "X-Workspace-Request": "1"})
    with urllib.request.urlopen(request, timeout=5) as response:
        fixture = json.load(response)
    backup = docker("exec", "shortener-lab-db", "pg_dump", "-U", "shortener", "-d", "shortener_lab", "-Fc")
    (OUTPUT / "backup.dump").write_bytes(backup)
    events = []
    failures, alarming = 0, False
    started = time.monotonic()
    try:
        docker("stop", "--time", "10", "shortener-lab-app")
        for _ in range(3):
            result = probe("http://127.0.0.1:18080")
            failures, alarming, event = transition(failures, alarming, result["healthy"])
            events.append({**result, "event": event})
            time.sleep(1)
        if not alarming:
            raise RuntimeError("Outage failed to trigger an alert")
    finally:
        docker("start", "shortener-lab-app")
    for _ in range(60):
        result = probe("http://127.0.0.1:18080")
        failures, alarming, event = transition(failures, alarming, result["healthy"])
        events.append({**result, "event": event})
        if event == "RECOVERED":
            break
        time.sleep(1)
    else:
        raise RuntimeError("Recovery timed out")
    # A unique recovery database keeps earlier evidence and the working database intact.
    recovery = "recovery_" + str(time.time_ns())
    docker("exec", "shortener-lab-db", "createdb", "-U", "shortener", recovery)
    subprocess.run(["docker", "exec", "-i", "shortener-lab-db", "pg_restore", "-U", "shortener", "-d", recovery, "--exit-on-error"], input=backup, check=True, capture_output=True, timeout=120)
    query = 'SELECT row_to_json(l) FROM "Link" l ORDER BY id;'
    rows = [docker("exec", "shortener-lab-db", "psql", "-U", "shortener", "-d", database, "-Atc", query).decode().strip() for database in ("shortener_lab", recovery)]
    if rows[0] != rows[1] or not rows[0]:
        raise RuntimeError("Restored links do not match")
    report = {"events": events, "recoverySeconds": round(time.monotonic() - started, 2), "restoredLinks": len(rows[1].splitlines()), "recoveryDatabase": recovery, "fixture": fixture}
    (OUTPUT / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    run()
