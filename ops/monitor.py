import argparse
import json
import time
import urllib.request
from datetime import datetime, timezone


def transition(failures, alarming, healthy, threshold=3):
    if healthy:
        return 0, False, "RECOVERED" if alarming else None
    failures += 1
    return failures, failures >= threshold, "ALERT" if failures >= threshold and not alarming else None


def probe(url):
    started = time.monotonic()
    try:
        with urllib.request.urlopen(url + "/health", timeout=2) as response:
            healthy = response.status == 200 and json.load(response).get("status") == "ok"
        error = None if healthy else "Unhealthy response"
    except (OSError, ValueError, AttributeError) as exception:
        healthy, error = False, str(exception)
    return {"healthy": healthy, "latencyMs": round((time.monotonic() - started) * 1000, 2), "error": error}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Monitor the isolated local shortener lab; emit JSON lines.")
    parser.add_argument("--samples", type=int, default=60)
    args = parser.parse_args()
    failures, alarming = 0, False
    for _ in range(args.samples):
        result = probe("http://127.0.0.1:18080")
        failures, alarming, event = transition(failures, alarming, result["healthy"])
        print(json.dumps({"timestamp": datetime.now(timezone.utc).isoformat(), **result, "event": event}), flush=True)
        time.sleep(1)
