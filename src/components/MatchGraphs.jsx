import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { fetchAllMatches } from '../services/api';
import { getSummaryGraphs } from '../services/performance';
import PerformanceChart from './PerformanceChart';

export default function MatchGraphs({ match, teamNames, team = '', eventFilter = '' }) {
  // 1. Each pair of switches controls one view on Match Summary.
  const flags = useOutletContext();
  const hasCurrent = flags.match_team_graph || flags.match_player_graph;
  const hasHistory = flags.history_team_graph || flags.history_player_graph;
  const canDraw = flags.performance_line_graph || flags.performance_bar_graph;
  const [view, setView] = useState('current');
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(false);
  const showHistory = hasHistory && (!hasCurrent || view === 'history');

  // 2. Current Match already has its data. Load all cards only for Track Record.
  const loadHistory = canDraw && showHistory && !history && !error;
  useEffect(() => {
    if (!loadHistory) return;
    let active = true;
    async function loadMatches() {
      try {
        const matches = await fetchAllMatches();
        if (active) setHistory(matches);
      } catch {
        if (active) setError(true);
      }
    }
    loadMatches();
    return () => { active = false; };
  }, [loadHistory]);

  if (!canDraw || (!hasCurrent && !hasHistory)) return null;

  let showTeams = flags.match_team_graph;
  let showPlayers = flags.match_player_graph;
  let matches = null;
  let description = 'Goals and fouls in this match only.';
  if (showHistory) {
    showTeams = flags.history_team_graph;
    showPlayers = flags.history_player_graph;
    matches = history;
    description = 'Totals across all saved matches. Choose a name to see each match separately.';
  }

  if (eventFilter) {
    const label = eventFilter === 'goal' ? 'Goals' : 'Fouls';
    description = label + (showHistory ? ' across saved matches.' : ' in this match only.');
  }

  // 3. Both graphs use the same saved events and the same team filter.
  const ready = !showHistory || history !== null;
  let records;
  if (ready) records = getSummaryGraphs(match, teamNames, team, flags, matches, eventFilter);

  return (
    <section className="match-graphs" aria-label="Match performance">
      <style>{styles}</style>
      <div className="match-graph-header">
        {hasCurrent && hasHistory ? (
          <div className="summary-team-chips" role="group" aria-label="Performance period">
            <button type="button" aria-pressed={!showHistory} onClick={() => setView('current')}>Current Match</button>
            <button type="button" aria-pressed={showHistory} onClick={() => setView('history')}>Track Record</button>
          </div>
        ) : (
          <h2>{showHistory ? 'Track Record' : 'Current Match'}</h2>
        )}
        {ready && <p>{description}</p>}
      </div>
      {loadHistory && <p role="status">Loading saved matches…</p>}
      {showHistory && error && (
        <p role="alert">Could not load saved matches. <button onClick={() => setError(false)}>Try again</button></p>
      )}
      {ready && (
        <div className="match-graph-grid" key={view + team + ':' + eventFilter}>
          {showTeams && <GraphCard type="Team" eventFilter={eventFilter} rows={records.teams} history={showHistory} />}
          {showPlayers && <GraphCard type="Player" eventFilter={eventFilter} rows={records.players} history={showHistory} />}
        </div>
      )}
    </section>
  );
}

// The same card works for teams and players. A blank choice compares the totals.
function GraphCard({ type, rows, history, eventFilter }) {
  const flags = useOutletContext();
  const [choice, setChoice] = useState('');
  const selected = rows.find(row => String(row.key) === choice);
  let data = rows;
  let compare = type;
  if (selected) {
    data = selected.matches;
    compare = null;
  }

  return (
    <div className="match-graph-card">
      {history && rows.length > 0 && (
        <select aria-label={type + ' track record'} value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">All {type.toLowerCase()}s · totals</option>
          {rows.map(row => (
            <option key={row.key} value={row.key}>
              {row.name} · {row.matches.length} {row.matches.length === 1 ? 'match' : 'matches'}
            </option>
          ))}
        </select>
      )}
      {data.length === 0 ? (
        <p>No {type.toLowerCase()} records found.</p>
      ) : (
        <PerformanceChart key={choice} eventFilter={eventFilter} heading={type + ' performance'} data={data} compare={compare}
          lineGraph={flags.performance_line_graph} barGraph={flags.performance_bar_graph} />
      )}
    </div>
  );
}

// Keep the two cards beside each other on a laptop and stack them on a phone.
const styles = `
.match-graphs { width: 100%; max-width: 1328px; margin: 16px auto 0; padding: 0 16px; }
.match-graph-header { display: flex; gap: 10px 16px; flex-wrap: wrap; align-items: center; margin-bottom: 14px; }
.match-graph-header h2 { font-size: 18px; }
.match-graphs p { color: #486051; font-size: 14px; line-height: 1.5; }
.match-graph-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: 18px; }
.match-graph-card { min-width: 0; background: white; border: 1px solid #dce6df; border-radius: 16px; padding: clamp(12px, 2vw, 20px); }
.match-graph-card select { width: 100%; padding: 9px 12px; font: inherit; font-size: 14px; color: #133c24; background: #f6faf7; border: 1px solid #c9dfcf; border-radius: 9px; margin-bottom: 16px; }
.match-graph-card .performance-chart { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; }
.match-graph-card .performance-chart h2 { font-size: 19px; margin: 0; }
.match-graph-card .graph-switch { display: flex; flex-wrap: wrap; }
.match-graph-card .graph-switch button { display: flex; gap: 6px; align-items: center; font-weight: 600; font-size: 13px; padding: 9px 11px; border-radius: 8px; background: #e7e8ea; }
.match-graph-card .graph-switch button[aria-pressed="true"] { color: white; background: #005321; }
.match-graph-card .graph-legend { width: 100%; margin-top: 2px; }
.match-graphs .perf-text-button, .match-graphs [role="alert"] button { margin: auto; color: #00642b; font-weight: 700; padding: 6px; }
.match-graphs button:hover { filter: brightness(.95); }
`;
