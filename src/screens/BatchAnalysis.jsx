import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { backendRequest, resolveVideoUrl } from '../services/api';
import './BatchAnalysis.css';
import PlayerSample from '../components/PlayerSample';
import usePlayerRefreshEnabled from '../hooks/usePlayerRefreshEnabled';

function Chunk({ chunk, act, busy, refreshPlayers }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const result = chunk.result;
  const events = result?.events || [];
  return <article className="batch-card">
    <h2>Chunk {chunk.index + 1}: {chunk.name}</h2>
    <p>{chunk.excluded ? 'Excluded from the combined highlight' : chunk.stage || chunk.status}</p>
    <p className="batch-muted">{chunk.clock ? `Match clock ${chunk.clock.label} (read ${chunk.clock.observed_at_seconds}s into the clip)` : 'No confirmed match clock — upload-order fallback'}</p>
    {!chunk.excluded && <progress max="100" value={chunk.progress_percent || 0} aria-label={`Chunk ${chunk.index + 1} progress`} />}
    {chunk.error && !chunk.excluded && <p role="alert">{chunk.error}</p>}
    {chunk.status === 'awaiting_team_confirmation' && !chunk.excluded && <form onSubmit={event => {
      event.preventDefault(); act(`chunks/${chunk.chunk_id}/teams`, { team_1_name: first.trim(), team_2_name: second.trim() });
    }}>
      <p>Confirm these kits. All chunks must use the same two teams; kit order can differ.</p>
      <div className="batch-kits">{[...(chunk.team_candidates || [])].sort((a, b) => a.cluster_id - b.cluster_id).map(candidate => <div key={candidate.cluster_id}>
        <PlayerSample candidate={candidate} enabled={refreshPlayers} />
        Team wearing kit {candidate.cluster_id}
        <input aria-label={`Team wearing kit ${candidate.cluster_id}`} required list="batch-teams" maxLength={100} value={candidate.cluster_id === 1 ? first : second}
          onChange={e => candidate.cluster_id === 1 ? setFirst(e.target.value) : setSecond(e.target.value)} />
      </div>)}</div>
      <button disabled={busy || !first.trim() || !second.trim() || first.trim().toLowerCase() === second.trim().toLowerCase()}>Confirm teams and analyse chunk</button>
    </form>}
    {chunk.status === 'failed' && !chunk.excluded && <div className="batch-actions">
      <button disabled={busy} onClick={() => act(`chunks/${chunk.chunk_id}/retry`)}>Retry chunk</button>
      <button disabled={busy} onClick={() => act(`chunks/${chunk.chunk_id}/exclude`)}>Exclude this failed chunk</button>
    </div>}
    {chunk.status === 'completed' && <>
      <p>{(result?.score_sheet || []).map(t => `${t.team_name} ${t.score}`).join(' — ')} · {events.length} detected events</p>
      {result?.match_id && <Link to="/summary" state={{ matchId: result.match_id }}>Open this chunk’s full results</Link>}
      {events.length === 0 && <p>No enabled events detected in this chunk.</p>}
      {events.map((event, index) => <details key={index} className="batch-event">
        <summary>{event.description || event.eventName || event.event} {Number.isFinite(event.timeSec) ? `· ${event.timeSec.toFixed(1)}s` : ''}</summary>
        {(event.clip_url || event.clipFileLocation) ? <video controls preload="none" src={resolveVideoUrl(event.clip_url || event.clipFileLocation)} /> : <p>This event has no video highlight.</p>}
      </details>)}
    </>}
  </article>;
}

export default function BatchAnalysis() {
  const refreshPlayers = usePlayerRefreshEnabled();
  const { batchId } = useParams();
  const [batch, setBatch] = useState(null);
  const [teams, setTeams] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { backendRequest('/api/teams').then(setTeams).catch(() => {}); }, []);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const value = await backendRequest(`/api/batches/${batchId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setBatch(value);
        if (value.status !== 'completed') timer = setTimeout(poll, 2000);
      } catch (err) {
        if (!controller.signal.aborted) { setError(err.message); timer = setTimeout(poll, 5000); }
      }
    }
    poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [batchId, refresh]);
  async function act(path, body) {
    setBusy(true); setError('');
    try {
      await backendRequest(`/api/batches/${batchId}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      setRefresh(n => n + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const ordered = batch?.order?.length ? batch.order.map(id => batch.chunks.find(c => c.chunk_id === id)) : [];
  return <main className="batch-screen">
    <nav><Link to="/home">Home</Link> · <Link to="/upload">Upload videos</Link></nav>
    <h1>Match chunks</h1>
    <p role="status">{batch ? `${batch.completed} of ${batch.total} included chunks analysed` : 'Loading your batch…'}</p>
    {error && <p role="alert">{error}</p>}
    <section className="batch-card">
      <h2>Main highlight</h2>
      {batch?.status === 'completed' ? <>
        {batch.reel_url ? <video controls preload="metadata" src={resolveVideoUrl(batch.reel_url)} /> : <p>No highlight clips were produced by the enabled features.</p>}
        <h3>Playback order</h3><ol>{ordered.map(c => <li key={c.chunk_id}>{c.name} — {c.clock?.label || 'upload-order fallback'}</li>)}</ol>
      </> : <p>{batch?.status === 'assembling' ? 'All included chunks are analysed. Building the combined highlight…' : 'The main highlight appears only after every included chunk finishes. Individual events are available below as each chunk completes.'}</p>}
      <p className="batch-muted">Readable match clocks first, earliest to latest. Untimed chunks follow in upload order. Events retain their order within each chunk.</p>
      {batch?.status === 'assembly_failed' && <><p role="alert">{batch.error}</p><button disabled={busy} onClick={() => act('retry-highlight')}>Retry combined highlight</button></>}
    </section>
    <datalist id="batch-teams">{teams.map(t => <option key={t.team_id} value={t.team_name} />)}</datalist>
    {batch?.chunks.map(chunk => <Chunk key={`${chunk.chunk_id}-${chunk.job_id}`} chunk={chunk} act={act} busy={busy} refreshPlayers={refreshPlayers} />)}
  </main>;
}
