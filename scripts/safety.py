"""Checks shared by setup tools; imports no database or backend modules."""
import ast
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DATABASE = "Final_footy_DB"


def load_config():
    config = json.loads((ROOT / "project.config.json").read_text(encoding="utf-8-sig"))
    if config.get("project") != "Final_Footy_Ai" or config.get("database") != DATABASE:
        raise RuntimeError("This setup only targets Final_footy_DB.")
    return config


def require_database_configuration(source):
    """Fail before import unless SQL_DATABASE reads our environment variable."""
    tree = ast.parse(source)
    assignments = [node for node in tree.body if isinstance(node, ast.Assign)
                   and any(isinstance(target, ast.Name) and target.id == "SQL_DATABASE"
                           for target in node.targets)]
    if len(assignments) != 1:
        raise RuntimeError("Review database configuration in the fetched branch before setup.")
    value = assignments[0].value
    is_getenv = (isinstance(value, ast.Call) and isinstance(value.func, ast.Attribute)
                 and isinstance(value.func.value, ast.Name) and value.func.value.id == "os"
                 and value.func.attr == "getenv" and value.args
                 and isinstance(value.args[0], ast.Constant)
                 and value.args[0].value == "FOOTY_SQL_DATABASE")
    if not is_getenv:
        raise RuntimeError("Fetched backend does not select SQL_DATABASE through FOOTY_SQL_DATABASE; stopped before import.")


def prepare_backend():
    config = load_config()
    record = json.loads((ROOT / "verification/backend-source.json").read_text(encoding="utf-8-sig"))
    checkout = ROOT / "backend"
    import hashlib
    manifest = json.loads((ROOT / "verification/backend-files.json").read_text())
    manifest.update(record.get("localFileHashes", {}))
    for name, digest in manifest.items():
        path = checkout / name
        # Users edit feature switches between analyses. Only the code is immutable.
        if name == "features.yaml" and path.is_file():
            continue
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise RuntimeError(f"Backend file differs from the project manifest: {name}")
    require_database_configuration((checkout / "backend/database.py").read_text(encoding="utf-8-sig"))
    os.environ["FOOTY_SQL_DATABASE"] = DATABASE
    os.environ["FOOTY_SQL_SERVER"] = config["sqlServer"]
    os.environ["FOOTY_ODBC_DRIVER"] = config["odbcDriver"]
    return config, checkout
