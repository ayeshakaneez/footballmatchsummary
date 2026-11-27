"""Initialize a new SQL Server database using only the fetched branch's models."""
import importlib
import json
import os
from pathlib import Path
import re
import sys

from safety import DATABASE, ROOT, prepare_backend


def canonical_sql_type(value):
    # SQL Server reflects an unspecified FLOAT as FLOAT(53); FLOAT(1..24)
    # uses the same storage as REAL, and FLOAT(25..53) uses 53-bit storage.
    value = value.upper().strip().split(" COLLATE ")[0]
    if value == "REAL":
        return "FLOAT(24)"
    match = re.fullmatch(r"FLOAT(?:\((\d+)\))?", value)
    if match:
        precision = int(match.group(1) or 53)
        return "FLOAT(24)" if precision <= 24 else "FLOAT(53)"
    return value


def main():
    config, checkout = prepare_backend()  # No backend imports before this check.
    os.chdir(checkout)
    sys.path.insert(0, str(checkout))
    from backend.database import Base, engine
    from backend import models  # noqa: F401 - registers the upstream model tables.
    from sqlalchemy import inspect, text
    from sqlalchemy.schema import CreateIndex, CreateTable

    with engine.connect() as connection:
        actual_database = connection.scalar(text("SELECT DB_NAME()"))
    if actual_database != DATABASE:
        raise RuntimeError(f"Refusing schema writes to {actual_database!r}.")
    Base.metadata.create_all(bind=engine)
    if (checkout / "backend/schema.py").is_file():
        schema = importlib.import_module("backend.schema")
        if callable(getattr(schema, "ensure_schema", None)):
            schema.ensure_schema(engine)

    inspector = inspect(engine)
    tables = []
    differences = []
    expected_names = {table.name for table in Base.metadata.sorted_tables}
    actual_names = set(inspector.get_table_names(schema="dbo"))
    if expected_names != actual_names:
        differences.append({"tablesExpected": sorted(expected_names), "tablesActual": sorted(actual_names)})
    for table in Base.metadata.sorted_tables:
        columns = inspector.get_columns(table.name, schema=table.schema or "dbo")
        actual_by_name = {column["name"]: column for column in columns}
        if set(table.columns.keys()) != set(actual_by_name):
            differences.append({"table": table.name, "columnNamesDiffer": True})
        for column in table.columns:
            actual = actual_by_name.get(column.name)
            if not actual:
                differences.append({"table": table.name, "missingColumn": column.name})
                continue
            expected_type = str(column.type.compile(dialect=engine.dialect))
            actual_type = str(actual["type"].compile(dialect=engine.dialect))
            if canonical_sql_type(expected_type) != canonical_sql_type(actual_type) or column.nullable != actual["nullable"]:
                differences.append({"table": table.name, "column": column.name,
                                    "expected": [expected_type, column.nullable],
                                    "actual": [actual_type, actual["nullable"]]})
            if bool(column.identity is not None or (column.primary_key and column.autoincrement is not False and str(column.type) == "INTEGER")) != bool(actual.get("identity")):
                differences.append({"table": table.name, "column": column.name, "identityDiffers": True})
        primary = inspector.get_pk_constraint(table.name, schema="dbo")
        if list(table.primary_key.columns.keys()) != primary["constrained_columns"]:
            differences.append({"table": table.name, "primaryKeyDiffers": True})
        foreign = inspector.get_foreign_keys(table.name, schema="dbo")
        expected_fk = {(tuple(element.parent.name for element in constraint.elements),
                        next(iter(constraint.elements)).column.table.name,
                        tuple(element.column.name for element in constraint.elements))
                       for constraint in table.foreign_key_constraints}
        actual_fk = {(tuple(item["constrained_columns"]), item["referred_table"], tuple(item["referred_columns"]))
                     for item in foreign}
        if expected_fk != actual_fk:
            differences.append({"table": table.name, "foreignKeysDiffer": True})
        indexes = inspector.get_indexes(table.name, schema="dbo")
        # SQLAlchemy's SQL Server dialect does not implement this reflection API.
        with engine.connect() as connection:
            rows = connection.execute(text("""
                SELECT i.name, c.name AS column_name
                FROM sys.indexes i
                JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
                JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
                WHERE i.object_id=OBJECT_ID(:table_name) AND i.is_unique_constraint=1
                ORDER BY i.name, ic.key_ordinal
            """), {"table_name": "dbo." + table.name}).mappings().all()
        grouped = {}
        for row in rows:
            grouped.setdefault(row["name"], []).append(row["column_name"])
        uniques = [{"name": name, "column_names": columns} for name, columns in grouped.items()]
        from sqlalchemy import UniqueConstraint
        expected_unique = {tuple(item.columns.keys()) for item in table.constraints if isinstance(item, UniqueConstraint)}
        actual_unique = {tuple(item["column_names"]) for item in uniques}
        if expected_unique != actual_unique:
            differences.append({"table": table.name, "uniqueConstraintsDiffer": True})
        expected_indexes = {(item.name, tuple(item.columns.keys()), bool(item.unique)) for item in table.indexes}
        actual_indexes = {(item["name"], tuple(item["column_names"]), bool(item["unique"]))
                          for item in indexes if not item.get("duplicates_constraint") and item["name"] not in grouped}
        if expected_indexes != actual_indexes:
            differences.append({"table": table.name, "indexesDiffer": True})
        tables.append({"name": table.name,
                       "columns": [{"name": c["name"], "type": str(c["type"]), "nullable": c["nullable"],
                                    "identity": c.get("identity")} for c in columns],
                       "primaryKey": primary, "foreignKeys": foreign,
                       "indexes": indexes, "uniqueConstraints": uniques})

    destination = ROOT / "database"
    destination.mkdir(exist_ok=True)
    statements = ["-- Generated from the exact GitHub backend models during setup.", f"USE [{DATABASE}];", "GO"]
    for table in Base.metadata.sorted_tables:
        statements.extend([str(CreateTable(table).compile(dialect=engine.dialect)).strip() + ";", "GO"])
    for table in Base.metadata.sorted_tables:
        for index in sorted(table.indexes, key=lambda item: item.name):
            statements.extend([str(CreateIndex(index).compile(dialect=engine.dialect)).strip() + ";", "GO"])
    (destination / "schema.sql").write_text("\n\n".join(statements) + "\n", encoding="utf-8")
    report = {"database": actual_database, "sqlServer": config["sqlServer"],
              "schemaMatchesBackendModels": not differences, "differences": differences, "tables": tables}
    (ROOT / "verification/database-schema.json").write_text(json.dumps(report, indent=2, default=str) + "\n", encoding="utf-8")
    engine.dispose()
    if differences:
        raise RuntimeError("Database schema differs from backend models; see verification/database-schema.json.")
    print(f"Verified {DATABASE}: {len(tables)} tables with upstream columns, keys, and indexes.")


if __name__ == "__main__":
    main()
