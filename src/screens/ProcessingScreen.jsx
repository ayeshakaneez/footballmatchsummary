import HighlightVideo from '../components/HighlightVideo';
import { FouledPlayer } from '../components/MatchEvents';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  fetchTeams, confirmTeams, getJobResult, getJobStatus,
  getBatchStatus, updateChunk, retryBatchHighlight, resolveVideoUrl,
  forgetAnalysis, getActiveAnalysis, rememberAnalysis, stopAnalysis,
} from '../services/api';
import { goalOrFoulDetails } from '../services/eventVisibility';

// 1. Logic shared by single videos and batches

// Edit here to change how often the page asks for progress. The times are in milliseconds.
const JOB_CHECK_MS = 1500;
const BATCH_CHECK_MS = 2000;
const BATCH_RETRY_MS = 5000;

const steps = [
  'Detecting team kits',
  'Confirming team names',
  'Analysing match footage',
  'Building summary & highlights',
];

// Show a frame count only while the server is analysing the video.
function frameMessage(job, finalizing) {
  if (job?.status !== 'processing' || finalizing) return '';

  const processed = job.processed_frames;
  const total = job.total_frames;
  if (!Number.isInteger(processed) || processed < 0) return '';
  if (!Number.isInteger(total) || total <= 0) return '';

  return `Detecting frames — ${processed.toLocaleString()} of ${total.toLocaleString()}`;
}

// Both forms show kit 1 first, even if the server sends kit 2 first.
function sortedKitPhotos(candidates) {
  const photos = [...(candidates || [])];
  return photos.sort((first, second) => first.cluster_id - second.cluster_id);
}

// The same rule applies to a single video and a batch.
function validTeamNames(first, second) {
  if (!first || !second) return false;
  return first.toLowerCase() !== second.toLowerCase();
}

// Both screens suggest team names from the same API. Users can still type a name.
function useTeamKits() {
  const flags = useOutletContext();
  const [photoIndexes, setPhotoIndexes] = useState({});
  const [teams, setTeams] = useState([]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadTeams() {
      try {
        const names = await fetchTeams(controller.signal);
        setTeams(names);
      } catch {
        // Manual entry still works when suggestions are unavailable.
      }
    }

    loadTeams();
    return () => controller.abort();
  }, []);

  // Both forms use this photo and Refresh player button. Each kit has its own index.
  function renderKitPhoto(candidate, videoId) {
    const kit = candidate.cluster_id;
    const key = videoId + '-' + kit;
    let photos = candidate.sample_images;
    if (!photos?.length) photos = [candidate.sample_image]; // Older jobs saved one photo.

    const images = [];
    for (const photo of photos) {
      if (photo && !images.includes(photo)) images.push(photo);
    }
    if (images.length === 0) return <div><p>No player photo available.</p></div>;

    const canRefresh = flags.refresh_player_samples !== false && images.length > 1;
    let index = 0;
    if (canRefresh) index = (photoIndexes[key] || 0) % images.length;
    function nextPhoto() {
      setPhotoIndexes(previous => ({ ...previous, [key]: index + 1 }));
    }

    return (
      <div>
        <img src={resolveVideoUrl(images[index])}
          alt={`Player wearing kit ${kit}, image ${index + 1} of ${images.length}`} />
        {canRefresh && <div style={styles.photoControls}>
          <button type="button" onClick={nextPhoto}
            aria-label={`Show another player wearing kit ${kit}`}
            style={styles.refreshButton}>
            ↻ Refresh player
          </button>
          <span aria-live="polite">{index + 1} / {images.length}</span>
        </div>}
      </div>
    );
  }

  return { teams, renderKitPhoto };
}

// One button for a single video, team confirmation and the entire batch.
function StopAnalysisButton({ type, id, disabled, stopping, setStopping }) {
  const flags = useOutletContext();
  const navigate = useNavigate();
  const dialog = useRef(null);
  const [error, setError] = useState('');
  if (!flags.stop_analysis) return null;

  function askToStop() {
    setError('');
    dialog.current.showModal();
  }

  async function confirmStop() {
    setStopping(true);
    setError('');
    try {
      await stopAnalysis(type, id);
      // Only change pages if this upload is still on screen.
      if (dialog.current?.open) navigate('/upload', { replace: true });
    } catch (err) {
      setError(err.message);
      setStopping(false);
    }
  }

  return <>
    <button type="button" className="stop-analysis" disabled={disabled || stopping}
      onClick={askToStop}>Stop Analysis</button>
    <dialog ref={dialog} className="stop-dialog" aria-labelledby="stop-title" aria-describedby="stop-message"
      onCancel={event => { if (stopping) event.preventDefault(); }}>
      <h2 id="stop-title">Stop analysis?</h2>
      <p id="stop-message">All results from this upload will be discarded, including any completed chunks.</p>
      {error && <p role="alert">{error}</p>}
      {stopping && <p role="status">Stopping analysis and removing results…</p>}
      <div>
        <button type="button" disabled={stopping} onClick={() => dialog.current.close()}>Continue</button>
        <button type="button" className="stop-analysis" disabled={stopping} onClick={confirmStop}>Yes, Stop</button>
      </div>
    </dialog>
  </>;
}

function ProcessingScreen() {
  // 1. Logic for one video
  const navigate = useNavigate();
  const upload = useLocation().state;
  const { teams, renderKitPhoto } = useTeamKits();
  const [saved] = useState(getActiveAnalysis);
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Opening the page from Upload gives us a job ID. On refresh we can resume the saved job.
  let jobId = upload?.jobId || upload?.uploadResult?.job_id;
  let fileName = upload?.fileName || '';
  if (saved?.type === 'job') {
    if (!jobId) jobId = saved.id;
    if (!fileName && saved.id === jobId) fileName = saved.fileName;
  }

  // Pause progress checks while the server discards this upload.
  useEffect(() => {
    if (!jobId || stopping) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer;

    async function checkJobStatus() {
      try {
        const jobStatus = await getJobStatus(jobId, signal);
        if (signal.aborted) return;
        setJob(jobStatus);

        if (jobStatus.status === 'failed') {
          forgetAnalysis('job', jobId);
          setError(jobStatus.error || 'Analysis failed.');
          return;
        }
        if (jobStatus.status === 'completed') {
          forgetAnalysis('job', jobId);
          const result = await getJobResult(jobId, signal);
          if (signal.aborted) return;

          // Replace the finished job so Back skips its progress screen.
          navigate('/summary', {
            replace: true,
            state: { matchId: result.match_id, result },
          });
          return;
        }

        // Still analysing or waiting for team confirmation. Check again later.
        if (!getActiveAnalysis()) rememberAnalysis('job', jobId, fileName);
        timer = setTimeout(checkJobStatus, JOB_CHECK_MS);
      } catch (err) {
        if (signal.aborted) return;
        if (err.status === 404) {
          forgetAnalysis('job', jobId);
          setJob({ status: 'missing', stage: 'This processing job is unavailable.' });
        }
        setError(err.message);
      }
    }
    checkJobStatus();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [jobId, fileName, navigate, attempt, stopping]);

  // Send both names when the user confirms the kits.
  async function submitTeamNames(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const firstTeam = form.get('team_1_name')?.trim();
    const secondTeam = form.get('team_2_name')?.trim();
    if (!validTeamNames(firstTeam, secondTeam)) {
      setError('Enter a different name for each detected team.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const names = { team_1_name: firstTeam, team_2_name: secondTeam };
      await confirmTeams(jobId, names);
      setJob(current => ({ ...current, status: 'queued', stage: 'Team names confirmed' }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function retryStatusCheck() {
    setError('');
    setAttempt(value => value + 1);
  }

  // Decide which step to highlight on the screen.
  const candidates = sortedKitPhotos(job?.team_candidates);
  const status = job?.status;
  const awaitingTeams = status === 'awaiting_team_confirmation';
  const jobEnded = ['completed', 'failed', 'missing'].includes(status);
  const serverStopping = status === 'stopping';
  const active = Boolean(jobId && !awaitingTeams && !error && !serverStopping && status !== 'failed');
  const teamsConfirmed = ['queued', 'processing', 'completed'].includes(status);
  const finalizing = teamsConfirmed && /summary|highlight|saving|complete/i.test(job?.stage || '');
  let currentStep = 0;
  if (finalizing) currentStep = 3;
  else if (teamsConfirmed) currentStep = 2;
  else if (awaitingTeams) currentStep = 1;

  const percent = Math.round(job?.progress_percent || 0);
  const progress = Math.max(0, Math.min(100, percent));
  const frameStatus = frameMessage(job, finalizing);
  let statusText = frameStatus || job?.stage || 'Connecting to analysis server...';
  if (!jobId) statusText = 'Upload a match video to begin.';
  if (serverStopping && job.error) statusText = job.error;

  let badge = 'LIVE ANALYSIS';
  if (awaitingTeams) badge = 'YOUR TURN';
  else if (serverStopping) badge = 'STOPPING';
  else if (error) badge = 'PAUSED';

  let heading = 'AI is analysing match footage...';
  if (!jobId) heading = 'Start a new analysis';
  else if (error) heading = 'Analysis needs attention';
  else if (serverStopping) heading = job.error ? 'Clean-up needs attention' : 'Stopping analysis…';
  else if (awaitingTeams) heading = 'Confirm the detected teams';

  let screenClass = 'processing-screen';
  if (awaitingTeams) screenClass += ' processing-screen--teams';
  let ringClass = 'processing-ring';
  if (active) ringClass += ' processing-ring--active';
  let confirmLabel = 'Confirm teams and continue';
  if (saving) confirmLabel = 'Confirming...';

  // 2. Screen (JSX) for one video
  function renderKit(candidate) {
    const kit = candidate.cluster_id;
    return (
      <div key={kit} className="processing-team-card">
        {renderKitPhoto(candidate, jobId)}
        <span>Team wearing kit {kit}</span>
        <input
          aria-label={`Team wearing kit ${kit}`}
          name={`team_${kit}_name`}
          required
          maxLength={100}
          placeholder="Enter team name"
          list="roster-teams"
        />
      </div>
    );
  }

  const canResume = Boolean(jobId && !jobEnded);
  let badgeClass = '';
  if (active) badgeClass = 'is-live';

  function renderStep(step, index) {
    let currentLabel;
    let style = '';
    let icon = index + 1;
    if (index < currentStep) {
      style = 'is-done';
      icon = '✓';
    } else if (index === currentStep) {
      currentLabel = 'step';
      style = 'is-current';
    }

    return (
      <li key={step} className={style} aria-current={currentLabel}>
        <span className="processing-step-icon" aria-hidden="true">{icon}</span>
        <span>{step}</span>
      </li>
    );
  }

  return (
    <main className={screenClass}>
      <style>{processingCss}</style>
      <div className="processing-glow processing-glow--top" aria-hidden="true" />
      <div className="processing-glow processing-glow--bottom" aria-hidden="true" />
      <div className="processing-content">
        <header className="processing-header">
          <div className="processing-brand">Football AI</div>
          <span className="processing-badge"><span className={badgeClass} />{badge}</span>
        </header>
        <div
          className={ringClass}
          role="progressbar"
          aria-label="Analysis progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-valuetext={frameStatus || undefined}
        >
          <div className="processing-orbit" aria-hidden="true" />
          <svg className="processing-ring-track" viewBox="0 0 220 220" aria-hidden="true">
            <circle className="processing-track" cx="110" cy="110" r="84" />
            <circle className="processing-progress" cx="110" cy="110" r="84" pathLength="100" strokeDasharray={`${progress} 100`} />
          </svg>
          <div className="processing-ring-center" aria-hidden="true">
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="m7 14 4-4 4 3 5-7" />
              <path d="M16 6h4v4" />
            </svg>
          </div>
          {!frameStatus && <span className="processing-percent">{progress}%</span>}
        </div>
        <div className="processing-copy">
          <h1>{heading}</h1>
          <p role="status">{statusText}</p>
          {fileName && <p className="processing-file">File: {fileName}</p>}
        </div>
        {awaitingTeams && (
          <form className="processing-team-form" onSubmit={submitTeamNames}>
            <p>Name the team wearing each pictured kit to continue the analysis.</p>
            <datalist id="roster-teams">
              {teams.map(team => (
                <option key={team.team_id} value={team.team_name}>{team.short_code}</option>
              ))}
            </datalist>
            <div className="processing-team-grid">{candidates.map(renderKit)}</div>
            <button className="processing-confirm" disabled={saving || candidates.length !== 2}>
              {confirmLabel}
            </button>
          </form>
        )}
        {jobId && !awaitingTeams && (
          <ol className="processing-steps">{steps.map(renderStep)}</ol>
        )}
        {error && (
          <div className="processing-error" role="alert">
            <p>{error}</p>
            <button onClick={retryStatusCheck}>Retry status check</button>
          </div>
        )}
      </div>
      <footer className="processing-footer">
        <p>POWERED BY <span aria-hidden="true" /> <strong>FOOTBALL INTELLIGENCE</strong></p>
        {canResume && <>
          <button onClick={() => navigate('/home')}>Home</button>
          <StopAnalysisButton key={jobId} type="job" id={jobId} disabled={saving || (serverStopping && !job.error)}
            stopping={stopping} setStopping={setStopping} />
          <small>Return through Upload Match or AI Analyst to continue this analysis.</small>
        </>}
        {!canResume && <button onClick={() => navigate('/upload')}>Back to upload</button>}
      </footer>
    </main>
  );
}

// Multiple videos. Each chunk belongs to the same batch.
function BatchAnalysis() {
  // 1. Logic for multiple videos
  const { batchId } = useParams();
  const { teams, renderKitPhoto } = useTeamKits();
  const [savedBatch, setBatch] = useState(null);
  const [teamNames, setTeamNames] = useState({});
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [refresh, setRefresh] = useState(0);

  // Keep the previous batch off screen while the new batch loads.
  let batch = null;
  if (savedBatch?.batch_id === batchId) batch = savedBatch;
  const serverStopping = batch?.status === 'stopping';

  // Stop checking this batch when the user leaves or refreshes it.
  useEffect(() => {
    if (stopping) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer;

    async function checkBatchStatus() {
      try {
        const latestBatch = await getBatchStatus(batchId, signal);
        if (signal.aborted) return;
        setBatch(latestBatch);
        setStatusError('');
        if (latestBatch.status === 'completed') {
          forgetAnalysis('batch', batchId);
          return;
        }
        if (!getActiveAnalysis()) rememberAnalysis('batch', batchId);
        timer = setTimeout(checkBatchStatus, BATCH_CHECK_MS);
      } catch (err) {
        if (signal.aborted) return;
        setStatusError(err.message);
        if (err.status === 404) {
          forgetAnalysis('batch', batchId);
          setBatch(null);
          return;
        }
        timer = setTimeout(checkBatchStatus, BATCH_RETRY_MS);
      }
    }
    checkBatchStatus();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [batchId, refresh, stopping]);

  // The reel belongs to the whole batch. Teams, retry and exclude belong to one chunk.
  async function sendBatchAction(action, chunkId, names) {
    setBusy(true);
    setError('');
    try {
      if (action === 'retry-reel') {
        await retryBatchHighlight(batchId);
      } else {
        await updateChunk(batchId, chunkId, action, names);
      }
      setRefresh(value => value + 1);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  let reelMessage = 'Your match will open when all included videos finish processing.';
  if (batch?.status === 'assembling') reelMessage = 'Preparing the match highlight reel…';
  if (serverStopping) reelMessage = 'This batch will not produce a highlight reel.';

  let teamInstructions = 'Name the team wearing each kit in this clip.';
  if (batch?.shared_team_reference) {
    teamInstructions = 'Name the team in each photo once. The other clips will use these same kits.';
  }

  // 2. Screen (JSX) for multiple videos
  // Back should skip the finished processing screen.
  if (batch?.status === 'completed') {
    return <Navigate replace to={'/summary/batch/' + batchId} />;
  }

  function renderEvent(event, index) {
    const details = goalOrFoulDetails(event);
    const player = details?.fouledPlayer;
    const video = event.clip_url || event.clipFileLocation;
    const time = event.timeSec ?? (event.clip_start_seconds + event.clip_offset_seconds);
    let timeLabel = '';
    if (Number.isFinite(time)) timeLabel = '· ' + time.toFixed(1) + 's';
    let label = event.description || event.eventName || event.event;
    if (details) label = `${details.label} · ${details.player} · ${details.team}`;

    let highlight = <p>This event has no video highlight.</p>;
    if (video) highlight = <HighlightVideo controls preload="none" src={resolveVideoUrl(video)} />;

    return <details key={index} className="batch-event">
      <summary>
        {label} {timeLabel}
        <FouledPlayer player={player} />
      </summary>
      {highlight}
    </details>;
  }

  function renderChunk(chunk) {
    // A retry gets a new job ID, so its two input fields start empty.
    const key = chunk.chunk_id + '-' + chunk.job_id;
    const inputs = teamNames[key] || {};
    const result = chunk.result;
    const events = result?.events || [];
    const canEdit = !chunk.excluded && !serverStopping;
    const needsTeams = chunk.status === 'awaiting_team_confirmation' && canEdit;
    const canRetry = chunk.status === 'failed' && canEdit;
    const finished = chunk.status === 'completed';
    let statusText = chunk.stage || chunk.status;
    if (chunk.excluded) statusText = 'Excluded from the match';

    let clockMessage = 'No confirmed match clock — upload-order fallback';
    if (chunk.clock) {
      clockMessage = `Match clock ${chunk.clock.label} (read ${chunk.clock.observed_at_seconds}s into the clip)`;
    }

    // Keep the kit names as typed. Trim spaces only when checking and sending them.
    const kitPhotos = sortedKitPhotos(chunk.team_candidates);
    const firstTeam = (inputs[1] || '').trim();
    const secondTeam = (inputs[2] || '').trim();
    const canConfirm = !busy && validTeamNames(firstTeam, secondTeam);

    function changeTeam(kit, name) {
      setTeamNames(previous => {
        const updatedNames = { ...previous[key], [kit]: name };
        return { ...previous, [key]: updatedNames };
      });
    }

    function confirmChunkTeams(event) {
      event.preventDefault();
      const names = { team_1_name: firstTeam, team_2_name: secondTeam };
      sendBatchAction('teams', chunk.chunk_id, names);
    }

    const scores = [];
    if (finished) {
      for (const team of result?.score_sheet || []) {
        scores.push(`${team.team_name} ${team.score}`);
      }
    }

    // Team confirmation for this clip.
    function renderKit(candidate) {
      const kit = candidate.cluster_id;
      return (
        <div key={kit}>
          {renderKitPhoto(candidate, key)}
          Team wearing kit {kit}
          <input
            aria-label={`Team wearing kit ${kit}`}
            required
            list="batch-teams"
            maxLength={100}
            value={inputs[kit] || ''}
            onChange={event => changeTeam(kit, event.target.value)}
          />
        </div>
      );
    }

    return <article key={key} className="batch-card">
      <h2>Chunk {chunk.index + 1}: {chunk.name}</h2>
      <p>{statusText}</p>
      <p className="batch-muted">{clockMessage}</p>
      {!chunk.excluded && <progress max="100" value={chunk.progress_percent || 0} aria-label={`Chunk ${chunk.index + 1} progress`} />}
      {chunk.error && !chunk.excluded && <p role="alert">{chunk.error}</p>}
      {needsTeams && <form onSubmit={confirmChunkTeams}>
        <p>{teamInstructions}</p>
        <div className="batch-kits">{kitPhotos.map(renderKit)}</div>
        <button disabled={!canConfirm}>Confirm teams and analyse chunk</button>
      </form>}
      {canRetry && <div className="batch-actions">
        <button disabled={busy} onClick={() => sendBatchAction('retry', chunk.chunk_id)}>
          Retry chunk
        </button>
        <button disabled={busy} onClick={() => sendBatchAction('exclude', chunk.chunk_id)}>
          Exclude this failed chunk
        </button>
      </div>}
      {finished && <>
        <p>{scores.join(' — ')} · {events.length} detected events</p>
        {/*
        {result?.match_id && <Link to="/summary" state={{ matchId: result.match_id }}>Open this chunk’s full results</Link>}
        */}
        {events.length === 0 && <p>No enabled events detected in this chunk.</p>}
        {/* Release video previews before the server removes the files. */}
        {!stopping && !serverStopping && events.map(renderEvent)}
      </>}
    </article>;
  }

  return <main className="batch-screen">
    <style>{processingCss}</style>
    <nav><Link to="/home">Home</Link> · <Link to="/upload">Upload videos</Link></nav>
    <header className="batch-heading">
      <h1>Match chunks</h1>
      {batch && <StopAnalysisButton key={batchId} type="batch" id={batchId} disabled={busy || (serverStopping && !batch.error)}
        stopping={stopping} setStopping={setStopping} />}
    </header>
    {!batch && !statusError && <p role="status">Loading your batch…</p>}
    {batch && !serverStopping && <p role="status">{batch.completed} of {batch.total} included chunks analysed</p>}
    {serverStopping && <p role="status">{batch.error || 'Stopping analysis and removing results…'}</p>}
    {statusError && <p role="alert">{statusError}</p>}
    {error && <p role="alert">{error}</p>}
    <datalist id="batch-teams">
      {teams.map(team => (
        <option key={team.team_id} value={team.team_name} />
      ))}
    </datalist>
    {batch?.chunks.map(renderChunk)}
    {batch && <section className="batch-card">
      <h2>Match highlights</h2>
      <p>{reelMessage}</p>
      {batch.status === 'assembly_failed' && (
        <>
          <p role="alert">{batch.error}</p>
          <button disabled={busy} onClick={() => sendBatchAction('retry-reel')}>
            Retry match highlight reel
          </button>
        </>
      )}
    </section>}
  </main>;
}

// 3. Styles
// #region Styles
const styles = {
  photoControls: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  refreshButton: {
    padding: '8px 12px',
    borderRadius: 8,
    background: '#e7f5eb',
    color: '#146c2e',
    cursor: 'pointer',
  },
};

const processingCss = `
/* Single video processing */
.processing-screen {
  min-height: 100vh;
  min-height: 100dvh;
  padding: 28px 20px 20px;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  background: var(--background-light);
}
.processing-glow { position: absolute; width: 250px; height: 250px; border-radius: 50%; background: #13ec3710; filter: blur(70px); pointer-events: none; }
.processing-glow--top { top: -90px; right: -70px; }
.processing-glow--bottom { bottom: -80px; left: -60px; }
.processing-content { position: relative; width: 100%; max-width: 360px; margin: auto; display: flex; flex-direction: column; align-items: center; padding: 12px 0 24px; }
.processing-screen--teams .processing-content { max-width: 600px; }
.processing-header { display: flex; align-items: center; justify-content: space-between; gap: 14px; width: 100%; margin-bottom: 38px; }
.processing-brand { display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 700; }
.processing-badge { display: flex; align-items: center; gap: 6px; border: 1px solid #13ec371a; padding: 7px 10px; background: #ffffff80; border-radius: 20px; font-size: 9px; font-weight: 600; letter-spacing: .6px; white-space: nowrap; }
.processing-badge > span { width: 6px; height: 6px; border-radius: 50%; background: var(--primary); }
.processing-badge .is-live { animation: processing-pulse 1.8s ease-in-out infinite; }
.processing-ring { width: 220px; height: 220px; position: relative; flex-shrink: 0; border-radius: 50%; background: #13ec3707; margin-bottom: 28px; }
.processing-orbit { position: absolute; inset: 14px; border: 1px solid #13ec3733; border-radius: 50%; }
.processing-orbit::after { content: ''; position: absolute; top: -4px; left: calc(50% - 4px); width: 8px; height: 8px; border-radius: 50%; background: var(--primary); box-shadow: 0 0 12px #13ec3766; }
.processing-ring--active .processing-orbit { animation: processing-orbit 3s linear infinite; }
.processing-ring-track { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); fill: none; stroke-width: 3; }
.processing-track { stroke: #13ec371a; }
.processing-progress { stroke: var(--primary); stroke-linecap: round; transition: stroke-dasharray .6s ease; }
.processing-ring-center { position: absolute; inset: 45px; display: grid; place-items: center; color: var(--primary); border-radius: 50%; background: white; box-shadow: 0 0 16px #13ec371a; }
.processing-percent { position: absolute; bottom: 20px; right: 24px; padding: 5px 12px; border-radius: 12px; background: var(--primary); font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.processing-copy { text-align: center; width: 100%; margin-bottom: 24px; }
.processing-copy h1 { max-width: 340px; margin: 0 auto 10px; font-size: 22px; line-height: 1.4; font-weight: 600; }
.processing-copy p { font-size: 14px; color: #6f7c71; line-height: 1.6; }
.processing-copy .processing-file { font-size: 11px; margin-top: 8px; overflow-wrap: anywhere; }
.processing-steps { list-style: none; width: 100%; display: grid; gap: 10px; }
.processing-steps li { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-radius: 12px; background: #ffffff66; color: #9da69e; font-size: 12px; }
.processing-steps li.is-current, .processing-steps li.is-done { color: var(--text-primary); }
.processing-steps li.is-current { background: white; box-shadow: 0 2px 12px #0d1b1004; }
.processing-step-icon { width: 22px; height: 22px; border: 1.5px solid #c6cec7; border-radius: 50%; display: grid; place-items: center; font-size: 11px; flex-shrink: 0; }
.is-current .processing-step-icon, .is-done .processing-step-icon { border-color: #0cb52a; color: #07811d; }
.processing-team-form { width: 100%; background: white; border: 1px solid #e5ece6; border-radius: 20px; padding: 20px; }
.processing-team-form > p { font-size: 13px; color: #6f7c71; line-height: 1.6; margin-bottom: 16px; }
.processing-team-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.processing-team-card { display: grid; gap: 10px; font-size: 12px; font-weight: 600; min-width: 0; }
.processing-team-card img { width: 100%; height: 160px; object-fit: contain; border-radius: 12px; background: #f2f5f2; }
.processing-team-card input { width: 100%; min-width: 0; border: 1px solid #dbe4dc; border-radius: 10px; padding: 12px 10px; background: #fafcfa; font: inherit; font-weight: 400; color: var(--text-primary); }
.processing-team-card input:focus-visible { outline: 2px solid #0cb52a; outline-offset: 2px; }
.processing-confirm { width: 100%; margin-top: 20px; padding: 15px 12px; border-radius: 12px; background: var(--primary); font-size: 13px; font-weight: 700; }
.processing-confirm:disabled { opacity: .5; cursor: wait; }
.processing-error { width: 100%; margin-top: 20px; background: #fff3f0; border: 1px solid #ffcdc5; border-radius: 12px; padding: 16px; color: #a32620; font-size: 13px; line-height: 1.5; }
.processing-error button { margin-top: 12px; color: inherit; text-decoration: underline; }
.processing-footer { position: relative; text-align: center; padding: 12px 0 8px; }
.processing-footer > p { display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 8px; font-weight: 600; letter-spacing: 1.2px; color: #8a998d; margin-bottom: 18px; }
.processing-footer p span { width: 24px; height: 1px; background: #d8e2da; }
.processing-footer strong { color: #0b9622; font-weight: 600; }
.processing-footer > button { font-size: 13px; color: #5a6f5f; padding: 8px 16px; }
.processing-footer small { display: block; font-size: 10px; color: #829085; margin-top: 6px; }
.processing-screen--teams .processing-header { max-width: 360px; margin-bottom: 20px; }
.processing-screen--teams .processing-ring { margin-bottom: 16px; }
@keyframes processing-orbit { to { transform: rotate(360deg); } }
@keyframes processing-pulse { 50% { opacity: .35; } }
@media (max-width: 380px) {
  .processing-screen { padding: 20px 16px; }
  .processing-brand { font-size: 16px; }
  .processing-header { gap: 8px; }
  .processing-team-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .processing-ring--active .processing-orbit, .processing-badge .is-live { animation: none; }
  .processing-progress { transition: none; }
}

/* Multiple video processing */
.batch-screen { max-width: 980px; margin: auto; padding: 28px 20px 80px; color: #17342a; }
.batch-screen a { color: #087f35; }
.batch-card { background: white; border: 1px solid #dfebe3; border-radius: 20px; padding: 24px; margin: 20px 0; box-shadow: 0 5px 20px #123c1710; }
.batch-card h2 { font-size: 20px; overflow-wrap: anywhere; }
.batch-muted { color: #62776a; font-size: 14px; }
.batch-screen video { width: 100%; max-height: 500px; background: #101b15; border-radius: 12px; margin-top: 12px; }
.batch-screen progress { width: 100%; accent-color: #0a983b; }
.batch-screen button { background: #078b36; color: white; border: 0; border-radius: 10px; padding: 12px 18px; cursor: pointer; margin: 8px 8px 8px 0; }
.batch-screen button:disabled { opacity: .5; cursor: default; }
.batch-screen [role=alert] { color: #a32d21; }
.batch-kits { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.batch-kits img { width: 100%; border-radius: 12px; }
.batch-kits input { box-sizing: border-box; width: 100%; padding: 12px; border: 1px solid #bacfc1; border-radius: 8px; margin: 10px 0; }
.batch-event { margin-top: 12px; padding: 12px; border: 1px solid #dfebe3; border-radius: 10px; }
.batch-event summary { cursor: pointer; }
@media (max-width: 560px) { .batch-kits { grid-template-columns: 1fr; } .batch-card { padding: 16px; } }

/* Stop Analysis and the confirmation popup */
.batch-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.stop-dialog { width: min(390px, calc(100% - 32px)); margin: auto; padding: 24px; border: 0; border-radius: 20px; text-align: left; color: var(--text-primary); }
.stop-dialog::backdrop { background: #0d1b1080; }
.stop-dialog h2 { font-size: 20px; }
.stop-dialog p { margin-top: 12px; line-height: 1.5; font-size: 14px; }
.stop-dialog [role=alert] { color: #a32620; }
.stop-dialog div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 20px; }
.stop-dialog button { padding: 12px 18px; margin: 0; border-radius: 12px; color: #146c2e; background: #e7f5eb; font-weight: 600; }
button.stop-analysis { padding: 12px 18px; margin: 0; border-radius: 12px; color: white; background: #ba2828; font-weight: 600; }
button.stop-analysis:hover:not(:disabled) { background: #991e1e; }
button.stop-analysis:disabled, .stop-dialog button:disabled { opacity: .55; cursor: wait; }
`;
// #endregion

export { BatchAnalysis };

export default ProcessingScreen;
