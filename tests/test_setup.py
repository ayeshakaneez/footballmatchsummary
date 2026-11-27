"""Exercise checks that prevent a different backend/database from passing setup."""
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from safety import require_database_configuration
from init_database import canonical_sql_type
from verify_backend import REQUIRED, missing_routes


class DatabaseSafetyTests(unittest.TestCase):
    def test_environment_selected_database_is_accepted(self):
        require_database_configuration('import os\nSQL_DATABASE = os.getenv("FOOTY_SQL_DATABASE", "old_default")')

    def test_hardcoded_original_database_is_rejected_before_import(self):
        with self.assertRaises(RuntimeError):
            require_database_configuration('SQL_DATABASE = "FootballDB"')

    def test_environment_name_in_comment_is_insufficient(self):
        with self.assertRaises(RuntimeError):
            require_database_configuration('# FOOTY_SQL_DATABASE\nSQL_DATABASE = "FootyDB"')

    def test_other_environment_variable_is_rejected(self):
        with self.assertRaises(RuntimeError):
            require_database_configuration('import os\nSQL_DATABASE = os.getenv("DATABASE_NAME", "FootballDB")')

    def test_reassignment_is_rejected(self):
        with self.assertRaises(RuntimeError):
            require_database_configuration('import os\nSQL_DATABASE = os.getenv("FOOTY_SQL_DATABASE")\nSQL_DATABASE = "FootballDB"')


class ContractTests(unittest.TestCase):
    def test_all_react_routes_are_present(self):
        self.assertEqual(missing_routes({"paths": {path: {method: {}} for path, method in REQUIRED.items()}}), [])

    def test_method_mismatch_is_rejected(self):
        document = {"paths": {path: {method: {}} for path, method in REQUIRED.items()}}
        document["paths"]["/api/processing/submit-file"] = {"get": {}}
        self.assertEqual(missing_routes(document), ["POST /api/processing/submit-file"])


class SchemaComparisonTests(unittest.TestCase):
    def test_sql_server_default_float_reflection(self):
        self.assertEqual(canonical_sql_type("FLOAT"), canonical_sql_type("FLOAT(53)"))
        self.assertEqual(canonical_sql_type("FLOAT(32)"), canonical_sql_type("FLOAT(53)"))

    def test_real_precision_is_not_confused_with_double(self):
        self.assertEqual(canonical_sql_type("REAL"), canonical_sql_type("FLOAT(24)"))
        self.assertNotEqual(canonical_sql_type("REAL"), canonical_sql_type("FLOAT"))

    def test_string_lengths_remain_distinct(self):
        self.assertNotEqual(canonical_sql_type("VARCHAR(100)"), canonical_sql_type("VARCHAR(200)"))


if __name__ == "__main__":
    unittest.main()
