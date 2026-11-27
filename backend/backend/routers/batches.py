"""Durable multi-chunk uploads, per-chunk processing and one final reel."""
import json
import os
import re
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from . import processing as p
from ..schemas import TeamConfirmationRequest
from batch_video import batch_ready, ordered_chunks, read_match_clock, combine_reels

router = APIRouter(prefix='/api/batches', tags=['batches'])
ROOT = p.PROJECT_ROOT / 'backend' / 'batches'
ROOT.mkdir(parents=True, exist_ok=True)
LOCK = threading.RLock()
STATES = {}
MAX_CHUNKS = 20


def _folder(batch_id):
    if not re.fullmatch(r'[a-f0-9-]{36}', batch_id):
        raise HTTPException(404, 'Batch not found.')
    return ROOT / batch_id


def _save(state):
    folder = _folder(state['batch_id'])
    folder.mkdir(parents=True, exist_ok=True)
    temporary = folder / 'state.tmp'
    temporary.write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
    os.replace(temporary, folder / 'state.json')
    STATES[state['batch_id']] = state


def _load(batch_id):
    if batch_id in STATES:
        return STATES[batch_id]
    path = _folder(batch_id) / 'state.json'
    if not path.is_file():
        raise HTTPException(404, 'Batch not found.')
    STATES[batch_id] = json.loads(path.read_text(encoding='utf-8'))
    return STATES[batch_id]


def _chunk(state, chunk_id):
    row = next((c for c in state['chunks'] if c['chunk_id'] == chunk_id), None)
    if row is None:
        raise HTTPException(404, 'Chunk not found.')
    return row


def _recover_saved_match(row):
    """A SQL commit may have succeeded just before a restart/checkpoint error."""
    if not hasattr(p, 'SessionLocal'):
        return False
    with p.SessionLocal() as db:
        match = db.scalar(p.select(p.Match).where(p.Match.job_id == row['job_id']))
        if match is None:
            return False
        summary = p.get_match_summary(match.match_id, db)
    plays = {play['teamId']: play['score'] for play in summary['play']}
    result = {'match_id': match.match_id, 'events': summary['events'],
        'score_sheet': [{'team_name': team['teamName'], 'score': plays.get(team['teamId'], 0)} for team in summary['teams']],
        'reel': p._reel(row['job_id']),
        'clips': [{'url': e['clipFileLocation']} for e in summary['events'] if e.get('clipFileLocation')]}
    row.update(status='completed', stage='Analysis complete', progress_percent=100, error=None, result=result)
    return True


def _schedule_if_ready(state):
    if state['status'] == 'processing' and batch_ready(state['chunks']):
        state['status'] = 'assembling'
        state['error'] = None
        _save(state)
        p.job_queue.submit(_assemble, state['batch_id'])


def update_from_job(job):
    batch_id = job.get('batch_id')
    if not batch_id:
        return
    with LOCK:
        state = _load(batch_id)
        row = next((c for c in state['chunks'] if c['job_id'] == job['job_id']), None)
        if row is None or row.get('excluded'):
            return
        # Avoid writing the entire manifest for every analysed frame.
        if row.get('status') == job['status'] and row.get('progress_percent') == job.get('progress_percent'):
            return
        row.update({key: job.get(key) for key in ('status', 'stage', 'progress_percent', 'error', 'result', 'team_candidates')})
        row['job'] = dict(job)
        _save(state)
        _schedule_if_ready(state)


def _detect(batch_id, chunk_id):
    with LOCK:
        state = _load(batch_id)
        row = _chunk(state, chunk_id)
        job_id, source = row['job_id'], row['source']
    try:
        p._set_job(job_id, status='detecting_teams', stage='Reading match clock', progress_percent=10)
        from scoreboard import paddle_ocr_fn
        try:
            engine = p.model_cache.paddle_ocr()
            clock = read_match_clock(source, paddle_ocr_fn(engine) if engine is not None else None)
        except Exception as exc:
            # Optional ordering evidence must never prevent event analysis.
            clock = None
            print(f'Match clock unavailable; using upload order: {exc}')
        with LOCK:
            row['clock'] = clock
            _save(state)
        p._detect_team_candidates(job_id)
    except Exception as exc:
        p._set_job(job_id, status='failed', stage='Chunk needs attention', error=str(exc))


def _assemble(batch_id):
    try:
        with LOCK:
            state = _load(batch_id)
            if not batch_ready(state['chunks']):
                raise RuntimeError('Every included chunk must finish before assembly.')
            ordered = ordered_chunks(state['chunks'])
            state['order'] = [c['chunk_id'] for c in ordered]
            paths = []
            for row in ordered:
                result = row.get('result') or {}
                if result.get('reel'):
                    path = p.CLIP_DIR / row['job_id'] / 'reel.mp4'
                    if not path.is_file():
                        raise RuntimeError(f"Highlight is missing for {row['name']}.")
                    paths.append(path)
                elif result.get('clips'):
                    raise RuntimeError(f"Chunk reel is missing for {row['name']}.")
        destination = _folder(batch_id) / 'main-highlight.mp4'
        if paths:
            combine_reels(paths, destination)
        with LOCK:
            state['status'] = 'completed'
            state['reel_url'] = f'/api/batches/{batch_id}/highlight' if paths else None
            state['error'] = None
            _save(state)
        # Completed/excluded sources are no longer needed. Failed chunks retain
        # their own isolated source until retried or explicitly excluded.
        for row in state['chunks']:
            source = Path(row['source']).resolve()
            if _folder(batch_id).resolve() in source.parents:
                source.unlink(missing_ok=True)
    except Exception as exc:
        with LOCK:
            state = _load(batch_id)
            state['status'] = 'assembly_failed'
            state['error'] = str(exc)
            _save(state)


def _public(state):
    chunks = []
    for row in state['chunks']:
        chunks.append({k: row.get(k) for k in ('chunk_id', 'job_id', 'index', 'name', 'status',
            'progress_percent', 'stage', 'clock', 'error', 'excluded', 'team_candidates', 'result')})
    included = [c for c in chunks if not c['excluded']]
    return {**{k: state.get(k) for k in ('batch_id', 'created_at', 'status', 'error', 'reel_url', 'order')},
            'chunks': chunks, 'completed': sum(c['status'] == 'completed' for c in included),
            'total': len(included), 'ordering': 'Readable match clocks first; untimed chunks follow in upload order.'}


@router.post('', status_code=202)
async def submit_batch(videos: list[UploadFile] = File(...), user_id: int | None = Form(None)):
    from feature_flags import load_features
    if not load_features().get('batch_uploads', True):
        raise HTTPException(409, 'Multiple-video uploads are disabled.')
    if not 2 <= len(videos) <= MAX_CHUNKS:
        raise HTTPException(422, f'Choose between 2 and {MAX_CHUNKS} chunks; use single upload for one video.')
    if any(Path(v.filename or '').suffix.lower() not in {'.mp4', '.mov', '.avi', '.mkv'} for v in videos):
        raise HTTPException(415, 'Use MP4, MOV, AVI or MKV files.')
    batch_id = str(uuid4())
    folder = _folder(batch_id)
    folder.mkdir(parents=True)
    state = {'batch_id': batch_id, 'created_at': datetime.now(timezone.utc).isoformat(),
             'user_id': user_id, 'status': 'processing', 'chunks': [], 'order': [], 'reel_url': None, 'error': None}
    written = []
    try:
        for index, video in enumerate(videos):
            chunk_id = str(uuid4())
            path = folder / (chunk_id + Path(video.filename).suffix.lower())
            written.append(path)
            size = 0
            with path.open('wb') as handle:
                while data := await video.read(1024 * 1024):
                    size += len(data)
                    if size > p.MAX_UPLOAD_BYTES:
                        raise HTTPException(413, f'{video.filename} exceeds 2 GB.')
                    handle.write(data)
            if not size:
                raise HTTPException(422, 'Empty videos are not supported.')
            state['chunks'].append({'chunk_id': chunk_id, 'index': index, 'name': Path(video.filename).name,
                'source': str(path), 'status': 'queued', 'stage': 'Queued for team detection',
                'progress_percent': 0, 'excluded': False, 'clock': None, 'result': None, 'error': None})
        # No processing starts until all files have been validated and received.
        with LOCK:
            for row in state['chunks']:
                job_id = p._create_job(Path(row['source']), user_id)
                with p._jobs_lock:
                    p._jobs[job_id]['batch_id'] = batch_id
                    p._jobs[job_id]['status'] = 'queued'
                    row['job'] = dict(p._jobs[job_id])
                row['job_id'] = job_id
            _save(state)
        for row in state['chunks']:
            p.job_queue.submit(_detect, batch_id, row['chunk_id'])
        return {'batch_id': batch_id, 'status': 'processing'}
    except Exception:
        for path in written:
            path.unlink(missing_ok=True)
        raise
    finally:
        for video in videos:
            await video.close()


@router.get('')
def list_batches():
    with LOCK:
        return [dict(batch_id=s['batch_id'], created_at=s['created_at'], status=s['status'], chunks=len(s['chunks']))
                for s in sorted(STATES.values(), key=lambda s: s['created_at'], reverse=True)]


@router.get('/{batch_id}')
def batch_status(batch_id: str):
    with LOCK:
        return _public(_load(batch_id))


@router.post('/{batch_id}/chunks/{chunk_id}/teams', status_code=202)
def confirm_chunk(batch_id: str, chunk_id: str, payload: TeamConfirmationRequest):
    with LOCK:
        state = _load(batch_id)
        row = _chunk(state, chunk_id)
        if row.get('excluded') or state['status'] != 'processing':
            raise HTTPException(409, 'This chunk is not awaiting analysis.')
        names = p._confirmed_team_names(payload)
        if state.get('teams') and set(names) != set(state['teams']):
            raise HTTPException(422, 'All chunks in a batch must belong to the same two teams. Kit order may differ.')
        answer = p.confirm_teams(row['job_id'], payload, None)
        state['teams'] = list(names)
        # confirm_teams updates its job directly; checkpoint that transition.
        update_from_job(p._job_snapshot(row['job_id']))
        _save(state)
        return answer


@router.post('/{batch_id}/chunks/{chunk_id}/retry', status_code=202)
def retry_chunk(batch_id: str, chunk_id: str):
    with LOCK:
        state = _load(batch_id)
        row = _chunk(state, chunk_id)
        if row['status'] != 'failed' or row.get('excluded') or state['status'] != 'processing':
            raise HTTPException(409, 'Only a failed included chunk can be retried.')
        if _recover_saved_match(row):
            _save(state)
            _schedule_if_ready(state)
            return {'status': 'completed'}
        if not Path(row['source']).is_file():
            raise HTTPException(409, 'Source video is unavailable; upload a new batch.')
        job_id = p._create_job(Path(row['source']), state.get('user_id'))
        with p._jobs_lock:
            p._jobs[job_id]['batch_id'] = batch_id
            p._jobs[job_id]['status'] = 'queued'
            row['job'] = dict(p._jobs[job_id])
        row.update(job_id=job_id, status='queued', stage='Queued for retry', error=None, result=None,
                   progress_percent=0, team_candidates=None, clock=None)
        _save(state)
        p.job_queue.submit(_detect, batch_id, chunk_id)
        return {'status': 'queued'}


@router.post('/{batch_id}/chunks/{chunk_id}/exclude')
def exclude_chunk(batch_id: str, chunk_id: str):
    with LOCK:
        state = _load(batch_id)
        row = _chunk(state, chunk_id)
        if state['status'] != 'processing' or row['status'] != 'failed':
            raise HTTPException(409, 'Only a failed chunk can be excluded.')
        if sum(not c.get('excluded') for c in state['chunks']) <= 1:
            raise HTTPException(409, 'Keep at least one included chunk.')
        row['excluded'] = True
        _save(state)
        _schedule_if_ready(state)
        return {'status': 'excluded'}


@router.post('/{batch_id}/retry-highlight', status_code=202)
def retry_highlight(batch_id: str):
    with LOCK:
        state = _load(batch_id)
        if state['status'] != 'assembly_failed':
            raise HTTPException(409, 'Highlight assembly has not failed.')
        state['status'] = 'processing'
        _schedule_if_ready(state)
        return {'status': state['status']}


@router.get('/{batch_id}/highlight')
def highlight(batch_id: str):
    with LOCK:
        state = _load(batch_id)
        if state['status'] != 'completed' or not state.get('reel_url'):
            raise HTTPException(409, 'The combined highlight is not available yet.')
    return FileResponse(_folder(batch_id) / 'main-highlight.mp4', media_type='video/mp4')


def restore_batches():
    with LOCK:
        for path in ROOT.glob('*/state.json'):
            try:
                state = json.loads(path.read_text(encoding='utf-8'))
                for row in state['chunks']:
                    job = row.get('job')
                    if job and row['status'] == 'awaiting_team_confirmation':
                        with p._jobs_lock:
                            p._jobs[job['job_id']] = job
                    elif row['status'] not in ('completed', 'failed') and not row.get('excluded'):
                        if not _recover_saved_match(row):
                            row.update(status='failed', error='Server restarted during analysis. Retry this chunk.')
                if state['status'] == 'assembling':
                    state.update(status='assembly_failed', error='Server restarted during highlight assembly. Retry assembly.')
                _save(state)
                _schedule_if_ready(state)
            except (OSError, ValueError, KeyError) as exc:
                print(f'Could not restore batch {path.parent.name}: {exc}')
