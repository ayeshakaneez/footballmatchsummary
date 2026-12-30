"""Test cancellation with a real queue, temporary videos and in-memory SQLite."""

import tempfile
import unittest
from pathlib import Path
from threading import Event
from time import sleep
from unittest.mock import patch
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

# Install the SQLite substitute before importing any router that uses SQL Server.
from tests.test_delete_history import Session, engine, get_db
from analysis_control import check_stopped
from backend import models
from backend.pipeline_runtime import SerialJobQueue
from backend.routers import batches, processing


class StopAnalysisTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name)
        self.flags = {"stop_analysis": True}
        self.queue = SerialJobQueue()
        for name in ("UPLOAD_DIR", "CLIP_DIR", "OUTPUT_DIR", "TEAM_SAMPLE_DIR", "PLAYER_IMAGE_DIR", "OCR_DIR"):
            path = root / name
            path.mkdir()
            self.enterContext(patch.object(processing, name, path))
        self.enterContext(patch.multiple(processing, _jobs={}, job_queue=self.queue, SessionLocal=Session))
        self.enterContext(patch.multiple(batches, ROOT=root / "batches", STATES={}))
        for module in (processing, batches):
            self.enterContext(patch.object(module, "load_features", return_value=self.flags))
        self.addCleanup(self.queue._executor.shutdown)

        models.Base.metadata.drop_all(engine)
        models.Base.metadata.create_all(engine)
        with Session.begin() as db:
            db.execute(text("PRAGMA foreign_keys = ON"))
            db.add(models.Match(match_id=25, job_id=str(uuid4()), status="completed"))
        app = FastAPI()
        app.include_router(processing.router)
        app.include_router(batches.router)
        app.dependency_overrides[processing.get_db] = get_db
        self.client = self.enterContext(TestClient(app))

    def single(self, status):
        source = processing.UPLOAD_DIR / f"{uuid4()}.mp4"
        source.write_bytes(b"source")
        job_id = processing._create_job(source, None)
        processing._set_job(job_id, status=status)
        return job_id, source

    def stop(self, url):
        response = self.client.post(url)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["status"], "stopped")
        with Session() as db:
            self.assertEqual(db.query(models.Match.match_id).all(), [(25,)])

    def test_confirmation_can_stop_only_when_enabled_and_before_completion(self):
        job_id, source = self.single("awaiting_team_confirmation")
        photo = processing.TEAM_SAMPLE_DIR / f"{job_id}-team-1.jpg"
        photo.write_bytes(b"kit")
        other_id, other_source = self.single("completed")
        url = "/api/processing/stop/" + job_id
        self.flags["stop_analysis"] = False
        self.assertEqual(self.client.post(url).status_code, 403)
        self.assertTrue(photo.exists())
        self.flags["stop_analysis"] = True
        self.assertEqual(self.client.post("/api/processing/stop/" + other_id).status_code, 409)
        self.stop(url)
        self.assertFalse(source.exists())
        self.assertFalse(photo.exists())
        self.assertTrue(other_source.exists())
        self.assertEqual(self.client.get("/api/processing/status/" + job_id).status_code, 404)

    def test_queued_video_never_runs_and_other_worker_is_untouched(self):
        release = Event()
        self.addCleanup(release.set)
        other = self.queue.submit(lambda key: release.wait(5), "unrelated")
        job_id, source = self.single("queued")
        queued = self.queue.submit(self.fail, job_id)
        self.stop("/api/processing/stop/" + job_id)
        self.assertTrue(queued.cancelled())
        self.assertFalse(other.done())
        self.assertFalse(source.exists())

    def test_running_worker_exits_before_stop_returns(self):
        started = Event()
        job_id, source = self.single("processing")

        def analyse(job):
            started.set()
            for _ in range(500):
                check_stopped()
                sleep(0.01)
            self.fail("The worker ignored the stop request.")

        active = self.queue.submit(analyse, job_id)
        self.assertTrue(started.wait(2))
        self.stop("/api/processing/stop/" + job_id)
        self.assertTrue(active.done())
        active.result()
        self.assertFalse(source.exists())

    def start_batch(self):
        # Supply the detector output ourselves so the test needs no model or GPU.
        files = [("videos", ("part.mp4", b"clip", "video/mp4"))] * 2
        response = self.client.post("/api/batches", files=files)
        return batches._load(response.json()["batch_id"])

    def finish_clip(self, job_id):
        processing._set_job(job_id, team_a_name="France", team_b_name="Argentina",
                            team_a_color="#0000FF", team_b_color="#FFFFFF")
        job = processing._job_snapshot(job_id)
        result = {"events": [{"event": "goal", "frame": 25, "team_name": "France"}],
                  "pipeline_metrics": {"phases_seconds": {}}}
        processing._finish_job(job, result, 25, {1: 1, 2: 0})

    def test_stop_after_first_clip_leaves_no_team_or_match_changes(self):
        with patch.object(self.queue, "submit"):
            state = self.start_batch()
            first = state["chunks"][0]
            self.finish_clip(first["job_id"])
        self.assertEqual(first["status"], "completed")
        self.assertEqual(len(first["result"]["events"]), 1)
        self.assertNotIn("match_id", first["result"])
        self.stop("/api/batches/" + state["batch_id"] + "/stop")
        with Session() as db:
            for table in (models.Team, models.TeamAlias, models.Player, models.Play,
                          models.Occurrence, models.Event):
                self.assertEqual(db.query(table).count(), 0)

    def test_completed_batch_commits_together_and_cannot_be_stopped(self):
        with patch.object(self.queue, "submit"):
            state = self.start_batch()
            for row in state["chunks"]:
                self.finish_clip(row["job_id"])
        batch_id = state["batch_id"]
        # Read the temporary results back as they would be after a restart.
        batches.STATES.clear()
        state = batches._load(batch_id)
        with Session() as db:
            self.assertEqual(db.query(models.Match).count(), 1)
        batches._assemble(batch_id)
        self.assertEqual(state["status"], "completed", state.get("error"))
        self.assertEqual(self.client.post("/api/batches/" + batch_id + "/stop").status_code, 409)
        with Session() as db:
            self.assertEqual(db.query(models.Match).count(), 3)
            self.assertEqual(db.query(models.Event).count(), 2)
            self.assertEqual(db.query(models.Occurrence).count(), 2)
            self.assertEqual(sorted(p.score for p in db.query(models.Play)), [0, 0, 1, 1])
        self.assertEqual(len({c["result"]["match_id"] for c in state["chunks"]}), 2)

    def test_single_stop_before_commit_rolls_back_the_team_and_events(self):
        job_id, _ = self.single("processing")
        insert = processing._persist_match

        def stop_before_commit(*args, **kwargs):
            match_id = insert(*args, **kwargs)
            processing._set_job(job_id, status="stopping")
            return match_id

        with patch.object(processing, "_persist_match", stop_before_commit):
            self.finish_clip(job_id)
        with Session() as db:
            self.assertEqual(db.query(models.Match).count(), 1)
            self.assertEqual(db.query(models.Team).count(), 0)
            self.assertEqual(db.query(models.Event).count(), 0)

    def test_finished_single_still_saves_with_switch_off(self):
        self.flags["stop_analysis"] = False
        job_id, _ = self.single("processing")
        self.finish_clip(job_id)
        self.assertEqual(processing.job_status(job_id)["status"], "completed")
        with Session() as db:
            saved = db.query(models.Match).filter_by(job_id=job_id).one()
            self.assertEqual(processing.job_result(job_id)["result"]["match_id"], saved.match_id)

    def test_stop_while_building_reel_cannot_recreate_batch(self):
        with patch.object(self.queue, "submit"):
            state = self.start_batch()
            for row in state["chunks"]:
                self.finish_clip(row["job_id"])
                folder = processing.CLIP_DIR / row["job_id"]
                folder.mkdir()
                (folder / "reel.mp4").write_bytes(b"video")
                row["result"]["reel"] = {"url": "/reel.mp4"}
        started = Event()

        def render(paths, destination):
            destination.write_bytes(b"partial")
            started.set()
            for _ in range(500):
                check_stopped()
                sleep(0.01)

        batch_id = state["batch_id"]
        with patch.object(batches, "combine_reels", render):
            task = self.queue.submit(batches._assemble, batch_id)
            self.assertTrue(started.wait(2))
            self.stop("/api/batches/" + batch_id + "/stop")
            self.assertTrue(task.done())
        self.assertFalse(batches._folder(batch_id).exists())
        batches.restore_batches()
        self.assertNotIn(batch_id, batches.STATES)

    def test_interrupted_stop_is_recovered_without_starting_the_next_clip(self):
        with patch.object(self.queue, "submit") as submit:
            state = self.start_batch()
            state.update(status="stopping", active_chunk_id=None)
            batches._save(state)
            batches.STATES.clear()
            submit.reset_mock()
            batches.restore_batches()
            submit.assert_not_called()
        self.assertFalse(batches._folder(state["batch_id"]).exists())
        self.assertFalse(processing._jobs)

    def test_batch_off_keeps_the_original_per_video_save(self):
        self.flags["stop_analysis"] = False
        with patch.object(self.queue, "submit"):
            state = self.start_batch()
            first = state["chunks"][0]
            self.finish_clip(first["job_id"])
        with Session() as db:
            self.assertEqual(db.query(models.Match).count(), 2)
            self.assertIsNotNone(first["result"]["match_id"])
        self.assertEqual(self.client.post("/api/batches/" + state["batch_id"] + "/stop").status_code, 403)

    def test_stop_discards_an_older_batch_with_a_saved_chunk(self):
        # Older batches wrote one match per chunk, even while others were queued.
        self.flags["stop_analysis"] = False
        with patch.object(self.queue, "submit"):
            files = [("videos", ("part.mp4", b"clip", "video/mp4"))] * 2
            batch_id = self.client.post("/api/batches", files=files).json()["batch_id"]
        state = batches._load(batch_id)
        first, second = state["chunks"]
        first.update(status="completed", result={"match_id": 26})
        processing._jobs[first["job_id"]].update(status="completed", result=first["result"])
        batches._save(state)
        with Session.begin() as db:
            db.add(models.Match(match_id=26, job_id=first["job_id"], status="completed"))
            db.flush()
            db.add(models.Play(match_id=26, play_id=26))
            db.add(models.Event(match_id=26, event_id=26, event_type="goal"))
            db.flush()
            db.add(models.Occurrence(event_id=26, play_id=26))
        clips = processing.CLIP_DIR / first["job_id"]
        clips.mkdir()
        (clips / "reel.mp4").write_bytes(b"reel")

        url = "/api/batches/" + batch_id
        self.assertEqual(self.client.post(url + "/stop").status_code, 403)
        self.flags["stop_analysis"] = True
        self.assertEqual(self.client.post("/api/processing/stop/" + second["job_id"]).status_code, 409)
        self.stop(url + "/stop")
        self.assertFalse(clips.exists())
        self.assertFalse(batches._folder(batch_id).exists())
        self.assertFalse(processing._jobs)
        batches.restore_batches()
        self.assertEqual(self.client.get(url).status_code, 404)
        with Session() as db:
            for table in (models.Play, models.Event, models.Occurrence):
                self.assertEqual(db.query(table).count(), 0)
