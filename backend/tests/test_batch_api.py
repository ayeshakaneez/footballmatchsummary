"""Batch lifecycle tests with isolated storage/queue; no SQL or ML execution."""
import importlib
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi import FastAPI
from fastapi.testclient import TestClient


class BatchApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        fake = ModuleType('backend.routers.processing')
        fake.PROJECT_ROOT = Path(self.temp.name)
        fake.CLIP_DIR = fake.PROJECT_ROOT / 'clips'
        fake.MAX_UPLOAD_BYTES = 1024
        fake._jobs = {}
        fake._jobs_lock = threading.Lock()
        self.tasks = []
        fake.job_queue = SimpleNamespace(submit=lambda fn, *args: self.tasks.append((fn, args)))
        def create(path, user):
            job_id = str(uuid4())
            fake._jobs[job_id] = dict(job_id=job_id, status='uploaded', video_path=str(path), user_id=user)
            return job_id
        fake._create_job = create
        fake._job_snapshot = lambda job: dict(fake._jobs[job])
        fake._confirmed_team_names = lambda payload: (payload.team_1_name, payload.team_2_name)
        def confirm(job, payload, background):
            if fake._jobs[job]['status'] != 'awaiting_team_confirmation':
                from fastapi import HTTPException
                raise HTTPException(409, 'Not awaiting confirmation')
            fake._jobs[job].update(status='queued', progress_percent=14)
            return {'job_id':job, 'status':'queued'}
        fake.confirm_teams = confirm
        package = importlib.import_module('backend.routers')
        spec = importlib.util.spec_from_file_location('backend.routers._batch_test', Path(__file__).parents[1] / 'backend/routers/batches.py')
        module = importlib.util.module_from_spec(spec)
        with patch.object(package, 'processing', fake, create=True):
            spec.loader.exec_module(module)
        self.b = module
        self.p = fake
        app = FastAPI()
        app.include_router(module.router)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def upload(self):
        response = self.client.post('/api/batches', files=[('videos', ('later.mp4', b'later', 'video/mp4')), ('videos', ('earlier.mp4', b'earlier', 'video/mp4'))])
        self.assertEqual(response.status_code, 202, response.text)
        batch_id = response.json()['batch_id']
        return self.b._load(batch_id)

    def complete(self, state, row, clock=None):
        path = self.p.CLIP_DIR / row['job_id'] / 'reel.mp4'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'reel')
        row['clock'] = clock
        job = self.p._jobs[row['job_id']]
        job.update(status='completed', progress_percent=100, result={'events': [], 'reel': {'url': 'reel'}, 'match_id': row['index'] + 1})
        self.b.update_from_job(job)

    def test_wait_order_assembly_and_persistence(self):
        state = self.upload()
        a,b = state['chunks']
        self.complete(state,a,dict(period=2,seconds=4200,label='70:00'))
        self.assertEqual(state['status'], 'processing')
        self.assertEqual(self.client.get(f"/api/batches/{state['batch_id']}/highlight").status_code,409)
        self.complete(state,b,dict(period=1,seconds=600,label='10:00'))
        self.assertEqual(state['status'], 'assembling')
        paths=[]
        def render(inputs,destination):
            paths.extend(inputs)
            destination.write_bytes(b'final')
        with patch.object(self.b, 'combine_reels', render):
            self.b._assemble(state['batch_id'])
        self.assertEqual([p.parent.name for p in paths],[b['job_id'],a['job_id']])
        self.assertEqual(state['status'],'completed')
        self.assertTrue(all(not Path(c['source']).exists() for c in state['chunks']))
        self.b.STATES.clear()
        self.b.restore_batches()
        saved=self.client.get(f"/api/batches/{state['batch_id']}").json()
        self.assertEqual(saved['completed'],2)
        self.assertEqual(saved['order'],[b['chunk_id'],a['chunk_id']])
        self.assertEqual(self.client.get(saved['reel_url']).content,b'final')

    def test_failure_retry_exclusion_and_no_premature_reel(self):
        state=self.upload(); a,b=state['chunks']; self.complete(state,a)
        job=self.p._jobs[b['job_id']]; job.update(status='failed',error='bad decode')
        self.b.update_from_job(job)
        self.assertEqual(state['status'],'processing')
        self.assertTrue(Path(b['source']).exists())
        old=b['job_id']
        self.assertEqual(self.client.post(f"/api/batches/{state['batch_id']}/chunks/{b['chunk_id']}/retry").status_code,202)
        self.assertNotEqual(old,b['job_id'])
        job=self.p._jobs[b['job_id']]; job.update(status='failed',error='again')
        self.b.update_from_job(job)
        self.assertEqual(self.client.post(f"/api/batches/{state['batch_id']}/chunks/{b['chunk_id']}/exclude").status_code,200)
        self.assertEqual(state['status'],'assembling')

    def test_restart_preserves_confirmations_but_marks_interrupted_jobs_failed(self):
        state=self.upload(); a,b=state['chunks']
        for row,status in [(a,'awaiting_team_confirmation'),(b,'processing')]:
            job=self.p._jobs[row['job_id']]; job.update(status=status,progress_percent=13)
            self.b.update_from_job(job)
        self.b.STATES.clear(); self.p._jobs.clear(); self.b.restore_batches()
        state=self.b._load(state['batch_id'])
        self.assertEqual(state['chunks'][0]['status'],'awaiting_team_confirmation')
        self.assertIn(a['job_id'],self.p._jobs)
        self.assertEqual(state['chunks'][1]['status'],'failed')

    def test_same_match_teams_allow_reversed_kit_order(self):
        state=self.upload()
        for row in state['chunks']:
            job=self.p._jobs[row['job_id']]; job.update(status='awaiting_team_confirmation',progress_percent=13)
            self.b.update_from_job(job)
        def confirm(row,first,second):
            return self.client.post(f"/api/batches/{state['batch_id']}/chunks/{row['chunk_id']}/teams",json={'team_1_name':first,'team_2_name':second})
        self.assertEqual(confirm(state['chunks'][0],'Blue','Red').status_code,202)
        self.assertEqual(confirm(state['chunks'][1],'Green','Blue').status_code,422)
        self.assertEqual(confirm(state['chunks'][1],'Red','Blue').status_code,202)

    def test_upload_validation_does_not_queue_partial_batch(self):
        response=self.client.post('/api/batches',files=[('videos',('ok.mp4',b'ok')),('videos',('big.mp4',b'x'*1025))])
        self.assertEqual(response.status_code,413)
        self.assertEqual(self.tasks,[])
        self.assertEqual(list(self.b.ROOT.glob('*/*.mp4')),[])

    def test_assembly_failure_can_be_retried(self):
        state=self.upload()
        for row in state['chunks']: self.complete(state,row)
        with patch.object(self.b,'combine_reels',side_effect=RuntimeError('encoder failed')):
            self.b._assemble(state['batch_id'])
        self.assertEqual(state['status'],'assembly_failed')
        self.assertIsNone(state['reel_url'])
        self.assertEqual(self.client.post(f"/api/batches/{state['batch_id']}/retry-highlight").status_code,202)
        self.assertEqual(state['status'],'assembling')
