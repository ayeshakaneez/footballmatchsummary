"""Exercise the four Performance views with in-memory matches and a fake Gemma reply."""
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import StaticPool


# Use a private SQLite engine, even when the history tests run in the same process.
class Base(DeclarativeBase):
    pass


engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
Session = sessionmaker(bind=engine)


def get_db():
    with Session() as db:
        yield db


database = types.ModuleType("backend.database")
database.Base, database.engine = Base, engine
database.SessionLocal, database.get_db = Session, get_db
sys.modules.setdefault("backend.database", database)

from backend import models
from backend.routers import batches, performance, processing

BASE_URL = "/api/performance/summary/"
FRANCE = {"performance_type": "team", "view_type": "breakdown", "keys": ["1"]}


class PerformanceSummaryTests(unittest.TestCase):
    def setUp(self):
        self.flags = {
            "performance_summary": True, "save_performance_summary": True,
            "team_performance": True, "player_performance": True, "performance_comparison": True,
            "player_team_filter": True, "player_full_name_match": False,
            "performance_include_assisters": False,
        }
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for change in (
            patch.object(batches, "ROOT", Path(folder.name)),
            patch.object(batches, "STATES", {}),
            patch.object(processing, "SessionLocal", Session),
            patch.object(performance, "SessionLocal", Session, create=True),
            patch.object(performance, "load_features", return_value=self.flags),
        ):
            change.start()
            self.addCleanup(change.stop)
        fake = patch.object(performance.written_summary, "generate_performance_summary", return_value="First.")
        self.generate = fake.start()
        self.addCleanup(fake.stop)

        models.Base.metadata.drop_all(engine)
        models.Base.metadata.create_all(engine)
        with Session.begin() as db:
            for key, team, player in [(1, "France", "Alex Díaz"), (2, "Argentina", "Sam Lee"), (3, "Paris", "Alex Diaz")]:
                db.add(models.Team(team_id=key, team_name=team))
                db.add(models.Player(player_id=key, name=player, team_id=key))
        self.add_match(25, 1, "goal")
        self.add_match(26, 2, "foul")
        app = FastAPI()
        app.include_router(performance.router)
        app.dependency_overrides[processing.get_db] = get_db
        app.dependency_overrides[sys.modules["backend.database"].get_db] = get_db
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def add_match(self, match_id, team_id, event):
        # One named player per team. The matching player and team IDs simplify fixtures.
        with Session.begin() as db:
            db.add(models.Match(match_id=match_id, job_id=f"job-{match_id}"))
            db.add(models.Play(play_id=match_id, match_id=match_id, team_id=team_id))
            db.add(models.Event(match_id=match_id, event_id=match_id, event_type=event))
            role = "scorer" if event == "goal" else "fouler"
            db.add(models.Occurrence(event_id=match_id, play_id=match_id, player_id=team_id, role=role))

    def post(self, action, selection=FRANCE):
        response = self.client.post(BASE_URL + action, json=selection)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def saved_row(self):
        with Session() as db:
            return db.query(models.PerformanceSummary).one()

    def test_saved_summary_is_shared_and_regeneration_updates_one_row(self):
        self.assertIsNone(self.post("read")["summary"])
        self.assertEqual(self.post("generate")["summary"], "First.")
        original = self.saved_row()
        self.assertEqual(json.loads(original.match_ids), [25])
        self.add_match(27, 2, "goal")  # Another team cannot make France's record stale.
        saved = self.post("read")
        self.assertEqual(saved["summary"], "First.")
        self.assertFalse(saved["outdated"])
        self.generate.assert_called_once()

        self.add_match(28, 1, "foul")
        self.assertTrue(self.post("read")["outdated"])
        self.generate.return_value = "Updated."
        self.post("generate")
        current = self.saved_row()
        self.assertEqual(current.summary_id, original.summary_id)
        self.assertEqual(current.created_at, original.created_at)
        self.assertEqual(json.loads(current.match_ids), [25, 28])
        self.assertEqual(current.summary_text, "Updated.")
        self.assertFalse(self.post("read")["outdated"])
        self.generate.return_value = "Regenerated."
        self.post("generate")
        self.assertEqual(self.saved_row().summary_text, "Regenerated.")

    def test_corrected_statistics_make_an_existing_summary_stale_even_with_the_same_ids(self):
        self.post("generate")
        with Session.begin() as db:
            db.get(models.Event, 25).event_type = "foul"
            db.query(models.Occurrence).filter_by(event_id=25).one().role = "fouler"
        self.assertTrue(self.post("read")["outdated"])
        self.assertEqual(self.saved_row().summary_text, "First.")

    def test_batch_is_one_match_and_every_match_beyond_five_is_counted(self):
        for match_id in range(27, 33):
            self.add_match(match_id, 1, "goal")
        batch = str(uuid4())
        batches.STATES[batch] = {
            "batch_id": batch, "status": "completed", "created_at": "2026-01-01T00:00:00",
            "chunks": [{"index": key, "job_id": f"job-{key}", "status": "completed",
                        "result": {"match_id": key}} for key in (27, 28)],
        }
        self.post("generate")
        saved = self.saved_row()
        self.assertEqual(json.loads(saved.match_ids), [25, 27, 28, 29, 30, 31, 32])
        row = json.loads(saved.graph_data)[0]
        self.assertEqual(len(row["matches"]), 6)
        self.assertEqual(row["goals"], 7)
        self.assertEqual(self.generate.call_args.args[0][0]["goals"], 7)

    def test_order_independent_comparisons_keep_players_and_teams_separate(self):
        for kind in ("team", "player"):
            selection = {"performance_type": kind, "view_type": "comparison", "keys": ["1", "2"]}
            self.generate.return_value = kind
            self.post("generate", selection)
            self.assertEqual(len(self.generate.call_args.args[0]), 2)
            reverse = {**selection, "keys": ["2", "1"]}
            self.assertEqual(self.post("read", reverse)["summary"], kind)
            self.assertFalse(self.post("read", reverse)["outdated"])
            self.post("generate", reverse)
        self.assertIsNone(self.post("read")["summary"])
        with Session() as db:
            self.assertEqual(db.query(models.PerformanceSummary).count(), 2)

    def test_player_team_filter_preserves_the_all_teams_summary(self):
        self.flags["player_full_name_match"] = True
        self.add_match(27, 3, "foul")
        player = {"performance_type": "player", "view_type": "breakdown", "keys": ["alex diaz"]}
        self.post("generate", player)
        self.assertEqual(json.loads(self.saved_row().match_ids), [25, 27])
        paris = {**player, "team_key": "3"}
        self.assertIsNone(self.post("read", paris)["summary"])
        self.generate.return_value = "Club."
        self.post("generate", paris)
        club = self.generate.call_args.args[0][0]
        self.assertEqual((len(club["matches"]), club["goals"], club["fouls"]), (1, 0, 1))
        self.assertEqual(self.post("read", player)["summary"], "First.")
        self.assertEqual(self.post("read", paris)["summary"], "Club.")

    def test_switches_disable_saving_and_generation_independently(self):
        self.post("generate")
        self.flags["save_performance_summary"] = False
        self.assertIsNone(self.post("read")["summary"])
        self.generate.return_value = "Temporary."
        self.assertEqual(self.post("generate")["summary"], "Temporary.")
        self.assertEqual(self.saved_row().summary_text, "First.")
        self.flags["performance_summary"] = False
        self.flags["save_performance_summary"] = True
        for action in ("read", "generate"):
            self.assertEqual(self.client.post(BASE_URL + action, json=FRANCE).status_code, 403)
        self.assertEqual(self.generate.call_count, 2)

    def test_manual_player_merge_and_team_filter_keep_separate_records(self):
        self.add_match(27, 3, "foul")
        manual = {"performance_type": "player", "view_type": "breakdown",
                  "keys": ["alex diaz"], "same_player": True}
        self.post("generate", manual)
        self.assertEqual(json.loads(self.saved_row().match_ids), [25, 27])
        self.post("generate", {**manual, "team_key": "3"})
        club = self.generate.call_args.args[0][0]
        self.assertEqual((club["team"], club["goals"], club["fouls"]), ("Paris", 0, 1))
        self.assertIsNone(self.post("read", {**manual, "same_player": False, "keys": ["1"]})["summary"])

    def test_assister_and_victim_do_not_count_as_scorer_and_fouler(self):
        with Session.begin() as db:
            db.add(models.Occurrence(event_id=25, play_id=25, player_id=2, role="assister"))
            db.add(models.Occurrence(event_id=26, play_id=26, player_id=1, role="fouled"))
        selection = {"performance_type": "player", "view_type": "comparison", "keys": ["1", "2"]}
        self.post("generate", selection)
        players = self.generate.call_args.args[0]
        self.assertNotIn("assists", players[1])
        self.assertEqual(len(players[1]["matches"]), 1)
        self.flags["performance_include_assisters"] = True
        self.assertTrue(self.post("read", selection)["outdated"])
        self.post("generate", selection)
        first, second = self.generate.call_args.args[0]
        self.assertEqual((first["goals"], first["fouls"], first["assists"]), (1, 0, 0))
        self.assertEqual((second["goals"], second["fouls"], second["assists"]), (0, 1, 1))
        self.assertEqual(len(second["matches"]), 2)

    def test_changed_matches_during_generation_do_not_overwrite_saved_text(self):
        self.post("generate")
        def change_history(*args):
            self.add_match(27, 1, "goal")
            return "Old totals."
        self.generate.side_effect = change_history
        response = self.client.post(BASE_URL + "generate", json=FRANCE)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.saved_row().summary_text, "First.")

    def test_failed_regeneration_leaves_previous_paragraph_intact(self):
        self.post("generate")
        self.generate.side_effect = HTTPException(503, "Ollama is offline.")
        response = self.client.post(BASE_URL + "generate", json=FRANCE)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(self.post("read")["summary"], "First.")
