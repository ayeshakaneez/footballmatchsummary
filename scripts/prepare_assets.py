"""Restore optional runtime assets without replacing any upstream source/weights."""
import hashlib
import json
from pathlib import Path
import shutil

from safety import ROOT, prepare_backend


def main():
    _, checkout = prepare_backend()
    manifest_path = ROOT / "runtime-assets/manifest.json"
    entries = json.loads(manifest_path.read_text(encoding="utf-8-sig")) if manifest_path.is_file() else []
    installed = []
    for entry in entries:
        relative = Path(entry["destination"])
        # Asset bundles can never inject code, replace a tracked model, or escape the checkout.
        allowed = (str(relative).replace("\\", "/") in {"models/ball_detector_best.pt", "models/checkpoint_088.pt", "models/config.json"}
                   or str(relative).replace("\\", "/").startswith(".cache/paddlex/official_models/"))
        if relative.is_absolute() or ".." in relative.parts or not allowed:
            raise RuntimeError(f"Unexpected runtime asset destination: {relative}")
        source = (ROOT / "runtime-assets" / relative).resolve()
        if not source.is_relative_to((ROOT / "runtime-assets").resolve()):
            raise RuntimeError("Asset path escapes bundle.")
        if hashlib.sha256(source.read_bytes()).hexdigest() != entry["sha256"]:
            raise RuntimeError(f"Runtime asset checksum mismatch: {relative}")
        destination = checkout / relative
        if destination.exists():
            installed.append({"path": relative.as_posix(), "status": "kept GitHub/existing asset"})
            continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
        installed.append({"path": relative.as_posix(), "sha256": entry["sha256"], "status": "copied optional reference runtime asset"})
    # Git LFS pointer text is not usable neural-network weights.
    pointers = []
    for path in (checkout / "models").rglob("*"):
        if path.is_file() and path.suffix.lower() in (".pt", ".pth", ".onnx") and path.stat().st_size < 1024:
            if path.read_bytes().startswith(b"version https://git-lfs.github.com/spec/"):
                pointers.append(path.relative_to(checkout).as_posix())
    (ROOT / "verification/runtime-assets.json").write_text(json.dumps({"assets": installed, "unresolvedGitLfsPointers": pointers}, indent=2) + "\n", encoding="utf-8")
    if pointers:
        raise RuntimeError("Install Git LFS and run git -C backend lfs pull. Model pointers are not weights: " + ", ".join(pointers))
    print(f"Checked {len(installed)} optional runtime assets; upstream files were preserved.")


if __name__ == "__main__":
    main()
