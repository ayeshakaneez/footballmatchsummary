import { useEffect, useRef, useState } from 'react';
import { backendRequest } from '../services/api';

export default function WrittenMatchSummary({ matchId }) {
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const activeRequest = useRef(null);

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, []);

  async function generateSummary() {
    if (activeRequest.current) return;

    const request = new AbortController();
    activeRequest.current = request;
    setGenerating(true);
    setError('');

    try {
      const result = await backendRequest(`/api/matches/${encodeURIComponent(matchId)}/written-summary`, {
        method: 'POST',
        signal: request.signal,
      });
      if (typeof result.summary !== 'string' || !result.summary.trim()) {
        throw new Error('The backend returned an empty summary. Please try again.');
      }
      if (!request.signal.aborted) setSummary(result.summary.trim());
    } catch (err) {
      if (!request.signal.aborted) setError(err.message || 'Could not generate the summary.');
    } finally {
      if (!request.signal.aborted) setGenerating(false);
      activeRequest.current = null;
    }
  }

  return (
    <div className="written-match-summary">
      <div role="status" aria-live="polite">
        {summary && <p>{summary}</p>}
        {generating && <p>Writing a summary of this clip…</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!summary && <button type="button" disabled={generating} onClick={generateSummary}>
        {error ? 'Retry written summary' : 'Generate written summary'}
      </button>}
    </div>
  );
}
