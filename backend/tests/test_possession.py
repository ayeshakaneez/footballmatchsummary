import copy
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend import models, written_summary
from backend.routers import processing
from feature_flags import load_features
from possession import PossessionTracker, combine, enabled, SWITCHES


class PossessionTests(unittest.TestCase):
    def setUp(self):
        teams = {1: "Chelsea", 2: "Arsenal"}
        squads = {1: [{"jersey_no": 20, "name": "Cole Palmer"}],
                  2: [{"jersey_no": 7, "name": "Saka"}]}
        self.tracker = PossessionTracker(teams, squads, {"detect_passes": True})
        self.people = [{"track_id": 1, "team_id": 1, "jersey_number": 20, "probability": 0.99},
                       {"track_id": 2, "team_id": 2, "jersey_number": 7, "probability": 0.99}]

    def test_switches(self):
        self.assertTrue(set(SWITCHES).issubset(load_features(log=False)))
        self.assertFalse(enabled(dict.fromkeys(SWITCHES, False)))
        for key in SWITCHES:
            self.assertTrue(enabled({key: True}))

    def test_gaps_cuts_and_contested_balls(self):
        players = {1: dict(team=1, team_confidence=1, bbox=[10, 10, 30, 100])}
        ball = [19, 99, 21, 101]
        def sample(frame, box=ball):
            self.tracker.observe(frame, 25, players, 1, box, {})

        sample(0)
        sample(3)
        sample(6, None)
        sample(9)
        sample(30)
        self.tracker.previous = None
        sample(33)
        players[2] = dict(players[1], team=2)
        sample(36)
        del players[2]
        sample(39)
        sample(42)
        sample(45, [10, 10, 20, 20])
        self.assertEqual(self.tracker.frames[1, 1], 6)
        stats = self.tracker.finish(25, {})
        self.assertEqual(stats["teams"][0]["unidentified"], 6 / 25)
        self.assertFalse(stats["teams"][0]["players"])

    def test_both_leaders_actions_and_weighted_batch(self):
        self.tracker.frames.update({(1, 1): 200, (1, 5): 40, (2, 2): 160})
        scorer = dict(self.people[0], role="scorer", player_name="Cole Palmer")
        completed = {"event": "pass", "actors": [dict(scorer, role="passer"), dict(team_id=1, role="receiver")]}
        incomplete = {"event": "pass", "actors": [dict(scorer, role="passer")]}
        result = dict(events=[dict(event="goal", actors=[scorer]), completed, incomplete],
                      player_tracks=self.people)
        original = copy.deepcopy(result)
        part = self.tracker.finish(10, result)
        self.assertEqual(original, result)
        first, second = part["teams"]
        self.assertEqual((first["percent"], second["percent"]), (60, 40))
        self.assertEqual(first["players"][0], dict(number=20, name="Cole Palmer", seconds=20, goals=1, passes=1))
        self.assertEqual(second["players"][0]["name"], "Saka")
        self.tracker.frames.clear()
        self.tracker.frames[2, 2] = 200
        other = self.tracker.finish(10, {"player_tracks": self.people})
        other["teams"].reverse()
        combined = combine([part, other])
        self.assertEqual(combined["teams"][0]["percent"], 40)
        self.assertEqual(combined["teams"][1]["players"][0]["seconds"], 36)
        self.assertIsNone(combine([None, part]))

    def test_gallery_needs_shirt_and_two_matching_views(self):
        import numpy as np
        from identity.auto_gallery import AutomaticGallery
        gallery = AutomaticGallery({1: "Chelsea"}, {})
        state = SimpleNamespace(team_id=1, jersey_candidates=[], jersey_number=None)
        gallery.samples[15] = (1, state, {5: (None, None), 8: (None, None)})
        gallery.references[1] = SimpleNamespace(jerseys=[20, 8], prototypes=np.eye(2))
        model = SimpleNamespace(embed=lambda photos: np.array([[1., 0.], [1., 0.]]))
        self.assertIsNone(gallery.match_holder(1, 15, model, None))
        gallery.shirt_reads[15] = [SimpleNamespace(confidence=.98, text="20")]
        self.assertEqual(gallery.match_holder(1, 15, model, None), 20)
        model.embed = lambda photos: np.eye(2)
        self.assertIsNone(gallery.match_holder(1, 15, model, None))

    def test_batch_recap_reads_correct_side_and_adds_only_known_passes(self):
        from backend.routers import batches
        self.tracker.frames.update({(1, 1): 200, (2, 2): 150})
        stats = self.tracker.finish(10, {"player_tracks": self.people})
        stats["teams"][1]["players"][0]["passes"] = 2
        combined = combine([stats, stats])
        body = dict(batchId="90c733ae-7df1-49a2-8a1d-8a4e986d5525", team="Arsenal", number=7, name="Saka")
        with patch.object(processing, "load_features", return_value={"written_player_summary": True}), \
             patch.object(batches, "combined_match", return_value={"possession": combined}), \
             patch.object(written_summary, "write_verified_lines", lambda choices, *args: " ".join(v[0] for v in choices.values())):
            paragraph = processing.player_summary(body)["summary"]
            self.assertIn("30 seconds", paragraph)
            self.assertIn("completed 4 passes", paragraph)
            self.assertNotIn("Palmer", paragraph)

    def test_commentary_must_agree_with_the_holder(self):
        self.tracker.frames.update({(1, 1): 20, (2, 2): 30})
        for track in self.people:
            track["probability"] = 0.88
        spoken = [dict(track_id=1, team_id=1, jersey_number=20),
                  dict(track_id=2, team_id=2, jersey_number=12)]
        result = self.tracker.finish(10, dict(player_tracks=self.people, commentary={"attached": spoken}))
        self.assertEqual(result["teams"][0]["players"][0]["name"], "Cole Palmer")
        self.assertFalse(result["teams"][1]["players"])
        self.assertEqual(combine([result, result])["teams"][1]["longestTrack"], 3)

    def test_conflicting_shirt_numbers(self):
        self.tracker.frames[1, 1] = 30
        gallery = SimpleNamespace(confirmed={1: (1, 10)}, blocked=set())
        data = self.tracker.finish(30, {"player_tracks": self.people}, gallery)
        self.assertEqual(data["teams"][0]["unidentified"], 1)

    def test_save_read_rollback_and_player_summary(self):
        engine = create_engine("sqlite://")
        models.Base.metadata.create_all(engine)
        self.tracker.frames[1, 1] = 200
        stats = self.tracker.finish(10, {"player_tracks": self.people})
        with Session(engine) as db:
            db.add(models.Match(match_id=25, job_id="example", status="completed"))
            db.commit()
            self.assertIsNone(processing.read_possession(db, 25))
            processing.save_possession(db, 25, {"possession": stats})
            db.rollback()
            self.assertIsNone(processing.read_possession(db, 25))
            processing.save_possession(db, 25, {"possession": stats})
            db.commit()
            self.assertEqual(processing.read_possession(db, 25), stats)
        body = dict(matchId=25, team="Chelsea", number=20, name="Cole Palmer", seconds=500)
        with patch.object(processing, "SessionLocal", lambda: Session(engine)), \
             patch.object(processing, "load_features", return_value={"written_player_summary": True}), \
             patch.object(written_summary, "write_verified_lines", lambda choices, *args: " ".join(v[0] for v in choices.values())):
            paragraph = processing.player_summary(body)["summary"]
            self.assertIn("20 seconds", paragraph)
            self.assertNotIn("500", paragraph)
            self.assertNotIn("pass", paragraph)
        with patch.object(processing, "load_features", return_value={"written_player_summary": False}):
            with self.assertRaises(processing.HTTPException) as caught:
                processing.player_summary(body)
            self.assertEqual(caught.exception.status_code, 403)
        engine.dispose()
