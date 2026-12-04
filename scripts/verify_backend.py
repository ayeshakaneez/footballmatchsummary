"""Start the actual backend and verify the API used by the copied React screens."""
import json
import os
import socket
import subprocess
import sys
import time
from urllib.error import URLError
from urllib.request import Request, urlopen

from safety import ROOT, prepare_backend

REQUIRED = {
    "/api/users/{user_id}": "get",
    "/api/features": "get",
    "/api/teams": "get",
    "/api/processing/submit-url": "post",
    "/api/players/{player_id}/reference-images": "post",
    "/api/players/{player_id}/reference-images/{image_id}": "delete",
    "/health": "get",
    "/api/users/register": "post",
    "/api/users/login": "post",
    "/api/matches": "get",
    "/api/matches/{match_id}": "get",
    "/api/matches/{match_id}/written-summary": "post",
    "/api/processing/submit-file": "post",
    "/api/processing/status/{job_id}": "get",
    "/api/processing/confirm-teams/{job_id}": "post",
    "/api/processing/result/{job_id}": "get",
}


def missing_routes(document):
    return [f"{method.upper()} {path}" for path, method in REQUIRED.items()
            if method not in document.get("paths", {}).get(path, {})]


def main():
    config, checkout = prepare_backend()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    def request(path):
        with urlopen(f"http://127.0.0.1:{port}{path}", timeout=3) as response:
            return json.load(response)
    logs = ROOT / "logs"
    logs.mkdir(exist_ok=True)
    with (logs / "setup-backend.log").open("w", encoding="utf-8") as output:
        process = subprocess.Popen([sys.executable, "-m", "uvicorn", "backend.app:app", "--host", "127.0.0.1", "--port", str(port)],
                                   cwd=checkout, env=os.environ.copy(), stdout=output, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("Backend startup failed. See logs/setup-backend.log.")
                try:
                    health = request("/health")
                    break
                except (URLError, TimeoutError):
                    time.sleep(0.5)
            else:
                raise RuntimeError("Backend startup timed out. See logs/setup-backend.log.")
            document = request("/openapi.json")
            missing = missing_routes(document)
            matches = request("/api/matches")
            if not isinstance(matches, list):
                missing.append("Match list must return the array expected by the React frontend.")
            teams = request("/api/teams")
            features = request("/api/features")
            with urlopen(Request(f"http://127.0.0.1:{port}/api/users/login",
                         data=json.dumps({"email": "demo@footyai.com", "password": "password123"}).encode(),
                         headers={"Content-Type": "application/json"}), timeout=5) as response:
                login = json.load(response)
            user = request("/api/users/" + str(login["user"]["userId"]))
            gallery = request("/api/players/1/reference-images")
            if not teams or not features.get("features") or not gallery.get("player_id") or not user:
                missing.append("Expected seeded teams, feature flags, player gallery and user profile.")
            if "delete" not in document.get("paths", {}).get("/api/players/{player_id}/reference-images/{image_id}", {}):
                missing.append("DELETE player reference image route")
            routes = {path: sorted(method for method in methods if method in {"get", "post", "put", "patch", "delete"})
                      for path, methods in document.get("paths", {}).items()}
            report = {"health": health, "teamCount": len(teams), "featureCount": len(features["features"]), "demoLoginVerified": True, "playerGalleryVerified": True, "frontendRoutesPresent": not missing, "errors": missing,
                      "allBackendRoutes": routes, "existingMatches": len(matches) if isinstance(matches, list) else None,
                      "videoProcessingTested": False,
                      "note": "A real video-processing test remains necessary; route checks do not establish model accuracy or asset availability."}
            (ROOT / "verification/api-contract.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
            if missing:
                raise RuntimeError("Fetched branch requires an API integration update: " + "; ".join(missing))
            print(f"Verified live backend health, database-backed match list, and {len(routes)} API paths.")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)


if __name__ == "__main__":
    main()
