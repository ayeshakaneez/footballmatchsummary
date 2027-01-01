"""Automatic match galleries use temporary folders and never need SQL Server."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import numpy as np

from feature_flags import load_features, visible_event_types
from identity import PlayerGallery
from identity import auto_gallery as auto
from scorer_identifier.identity import PlayerIdentityStore
from scorer_identifier.jersey_reader import OcrCandidate


class TestModel:
    name = "test"

    def embed(self, pictures):
        # Light changes distinguish images of the same shirt.
        angles = np.array([image.mean() / 300 for image in pictures])
        return np.stack([np.sin(angles), np.cos(angles)], axis=1)


class GalleryTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        scoped = patch.object(auto, "AUTO_ROOT", self.root / "automatic")
        scoped.start()
        self.addCleanup(scoped.stop)
        self.key = str(uuid4())
        self.teams = {1: "France"}
        self.squads = {1: [{"name": "Test Player", "jersey_no": 11}]}
        self.gallery = PlayerGallery(str(auto.match_folder(self.key)))

    def sample(self, colours=(30, 60), confidence=0.97):
        collector = auto.AutomaticGallery(self.teams, self.squads)
        store = PlayerIdentityStore(crop_stride=1)
        for n, colour in enumerate(colours):
            frame = np.full((220, 120, 3), colour, np.uint8)
            frame[::3] += 50
            player = {"team": 1, "team_confidence": confidence, "bbox": [5, 5, 115, 210],
                      "rear_facing_score": 1.0}
            state = store.update_player(n, frame, 12, player)
            collector.observe(n, frame, {12: player}, store)
        state.jersey_candidates = [OcrCandidate("11", 0.96, i) for i in range(len(colours))]
        return collector

    def test_switch_is_independent_of_manual_photos_and_events(self):
        path = self.root / "features.yaml"
        for manual in ("yes", "no"):
            for setting in ("yes", "no"):
                path.write_text(f"auto_player_gallery:\n  enabled: {setting}\n"
                                f"player_reference_images:\n  enabled: {manual}\n")
                flags = load_features(path)
                self.assertEqual(flags["auto_player_gallery"], setting == "yes")
                self.assertEqual(flags["player_reference_images"], manual == "yes")
                self.assertEqual(visible_event_types(flags), visible_event_types({}))

    def test_separate_frames_and_no_conflicting_numbers(self):
        vote = OcrCandidate("11", 0.99, 4)
        for other in (vote, OcrCandidate("12", 0.99, 8), OcrCandidate("11", 0.25, 8)):
            self.assertEqual(auto.confirmed_frames([vote, other]), (None, set()))

    def test_reuses_refs_only_for_same_match_and_caps_photos(self):
        result = self.sample().collect(self.key, TestModel(), None)
        self.assertEqual(result["images_added"], 2)
        self.assertTrue((Path(self.gallery.root) / "france" / "embeddings.npz").exists())
        self.assertEqual(self.gallery.members("France")[0]["name"], "Test Player")
        second = self.sample((85, 105)).collect(self.key, TestModel(), None)
        self.assertEqual(second["images_added"], 1)
        self.assertEqual(len(self.gallery.list_images("France", 11)), 3)
        other = str(uuid4())
        self.assertFalse(auto.match_folder(other).exists())
        auto.remove_gallery(other)
        self.assertEqual(len(self.gallery.list_images("France", 11)), 3)
        auto.remove_gallery(self.key)
        self.assertFalse(auto.match_folder(self.key).exists())

    def test_uncertain_team_missing_model_and_duplicate_frames(self):
        for sample, model in [(self.sample(confidence=0.25), TestModel()),
                              (self.sample(), None), (self.sample((40, 40)), TestModel())]:
            self.assertEqual(sample.collect(self.key, model, None)["images_added"], 0)
        self.assertFalse(auto.match_folder(self.key).exists())

    def test_no_name_if_shirt_has_zero_or_two_roster_matches(self):
        for roster in ([], self.squads[1] * 2):
            self.squads[1] = roster
            self.assertEqual(self.sample().collect(self.key, TestModel(), None)["images_added"], 0)

    def test_unrelated_appearance_cannot_extend_gallery(self):
        self.sample((5, 20)).collect(self.key, TestModel(), None)
        result = self.sample((190, 200)).collect(self.key, TestModel(), None)
        self.assertEqual(result["images_added"], 0)

    def test_rejects_unsafe_folder_name(self):
        with self.assertRaises(ValueError):
            auto.match_folder("../manual")
