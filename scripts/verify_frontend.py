"""Check byte-for-byte preservation of every supplied frontend source/asset."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def verify():
    manifest = json.loads((ROOT / "frontend.sha256.json").read_text(encoding="utf-8"))
    actual_files = {str(path.relative_to(ROOT)).replace("\\", "/")
                    for folder in ("src", "public") for path in (ROOT / folder).rglob("*") if path.is_file() and path.name != "roster.json"}
    expected_files = {name for name in manifest if name.startswith(("src/", "public/"))}
    errors = ["Added or removed frontend source/assets"] if actual_files != expected_files else []
    for name, expected in manifest.items():
        path = ROOT / name
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            errors.append(name)
    report = {"verifiedFiles": len(manifest), "identical": not errors, "differences": errors}
    (ROOT / "verification").mkdir(exist_ok=True)
    (ROOT / "verification/frontend-copy.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if errors:
        raise RuntimeError("Frontend differs from the supplied reference: " + ", ".join(errors))
    print(f"Verified {len(manifest)} project frontend files against the integration manifest.")


if __name__ == "__main__":
    verify()
