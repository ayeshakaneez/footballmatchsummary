"""Start the actual backend and verify the API used by the copied React screens."""
import json
import os
import socket
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from safety import ROOT, prepare_backend

REQUIRED = {
    "/api/players/roster": "get",
    "/api/players/roster-teams": "get",
    "/api/features": "get",
    "/api/teams": "get",
    "/api/processing/submit-url": "post",
    "/api/players/{player_id}/reference-images": "post",
    "/api/players/{player_id}/reference-images/{image_id}": "delete",
    "/health": "get",
    "/api/users/register": "post",
    "/api/users/login": "post",
    "/api/users/logout": "post",
    "/api/favorites": "get",
    "/api/favorites/{card_id}": "put",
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
            # Existing installations may have a demo account. New ones use sign-up.
            demo_login_verified = False
            try:
                with urlopen(Request(f"http://127.0.0.1:{port}/api/users/login",
                             data=json.dumps({"email": "demo@footyai.com", "password": "password123"}).encode(),
                             headers={"Content-Type": "application/json"}), timeout=5) as response:
                    login = json.load(response)
            except HTTPError as error:
                if error.code != 401:
                    raise
            else:
                demo_login_verified = bool(login.get("user", {}).get("userId"))
                if not demo_login_verified:
                    missing.append("Expected a user ID after login.")
            if not teams or not features.get("features"):
                missing.append("Expected seeded teams and feature flags.")
            roster = request("/api/players/roster")
            gallery_verified = False
            if roster and {"id", "team", "number", "name"} <= roster[0].keys():
                player = roster[0]
                gallery = request(f"/api/players/{player['id']}/reference-images")
                gallery_verified = gallery.get("player_id") == player["id"]
            if not gallery_verified:
                missing.append("Expected a roster player with a matching photo gallery.")
            routes = {path: sorted(method for method in methods if method in {"get", "post", "put", "patch", "delete"})
                      for path, methods in document.get("paths", {}).items()}
            report = {"health": health, "teamCount": len(teams), "featureCount": len(features["features"]), "demoLoginVerified": demo_login_verified, "playerGalleryVerified": gallery_verified, "frontendRoutesPresent": not missing, "errors": missing,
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
