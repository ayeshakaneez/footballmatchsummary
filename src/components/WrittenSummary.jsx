import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { fetchSavedWrittenSummary, fetchWrittenSummary } from '../services/api';

export default function WrittenSummary({ match, batchId = match.batchId, team = '' }) {
  const flags = useOutletContext() || {};
  const saveEnabled = flags.save_written_summary === true;
  const savedMatchId = match.match?.matchId || match.match_id || match.matchId;
  if (!batchId && !savedMatchId) return null;

  // A different match, team or save setting starts a fresh paragraph.
  let id = 'match-' + savedMatchId;
  if (batchId) id = 'batch-' + batchId;
  const key = id + '-' + team + '-' + saveEnabled;
  return (
    <Paragraph key={key} savedMatchId={savedMatchId} batchId={batchId} team={team} saveEnabled={saveEnabled} />
  );
}

function Paragraph({ savedMatchId, batchId, team, saveEnabled }) {
  // null means we still need to check the database. An empty string means no paragraph yet.
  let initialText = '';
  if (saveEnabled) initialText = null;
  const [summary, setSummary] = useState(initialText);
  const [summaryError, setSummaryError] = useState('');
  const [generating, setGenerating] = useState(false);
  const activeRequest = useRef(null);

  // Opening a match or choosing a team reads its paragraph without running Gemma.
  const loadSaved = saveEnabled && summary === null && !summaryError;
  useEffect(() => {
    if (!loadSaved) return;
    const request = new AbortController();

    async function loadParagraph() {
      try {
        const result = await fetchSavedWrittenSummary(savedMatchId, batchId, request.signal, team);
        if (!request.signal.aborted) setSummary(result.summary || '');
      } catch (err) {
        if (!request.signal.aborted) setSummaryError(err.message || 'Could not load the saved summary.');
      }
    }

    loadParagraph();
    return () => request.abort();
  }, [loadSaved, savedMatchId, batchId, team]);

  useEffect(() => {
    // Stop the previous team's generation when the selection changes.
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, []);

  // Keep the last paragraph visible until the new one is ready.
  async function generateSummary() {
    if (activeRequest.current) return;

    const request = new AbortController();
    activeRequest.current = request;
    setGenerating(true);
    setSummaryError('');

    try {
      const result = await fetchWrittenSummary(savedMatchId, batchId, request.signal, team);
      if (request.signal.aborted) return;
      let text = '';
      if (typeof result.summary === 'string') text = result.summary.trim();
      if (!text) throw new Error('The backend returned an empty summary. Please try again.');
      setSummary(text);
    } catch (err) {
      if (!request.signal.aborted) setSummaryError(err.message || 'Could not generate the summary.');
    } finally {
      if (!request.signal.aborted) setGenerating(false);
      if (activeRequest.current === request) activeRequest.current = null;
    }
  }

  // The database setting allows a saved paragraph to be replaced.
  const canGenerate = summary !== null;
  const retryLoading = summary === null && summaryError;
  let showButton = canGenerate;
  let buttonText = 'Generate written summary';
  if (summary) {
    showButton = saveEnabled;
    buttonText = 'Regenerate Summary';
  } else if (summaryError) {
    buttonText = 'Retry written summary';
  }

  return (
    <div className="written-match-summary">
      <style>{writtenCss}</style>
      <div role="status" aria-live="polite">
        {loadSaved && <p>Loading saved summary…</p>}
        {summary && <p>{summary}</p>}
        {generating && <p>Writing your match summary…</p>}
      </div>
      {summaryError && <p role="alert">{summaryError}</p>}
      {retryLoading && <button type="button" onClick={() => setSummaryError('')}>
        Retry loading summary
      </button>}
      {showButton && <button type="button" disabled={generating} onClick={generateSummary}>
        {buttonText}
      </button>}
    </div>
  );
}

// #region Styles
const writtenCss = `
.written-match-summary p { margin-top: 12px; line-height: 1.6; }
.written-match-summary [role="alert"] { color: #96281d; }
.written-match-summary button { margin-top: 14px; padding: 10px 16px; border-radius: 10px; background: var(--primary); color: var(--text-primary); font-weight: 600; }
.written-match-summary button:disabled { opacity: .6; cursor: wait; }
`;
// #endregion
