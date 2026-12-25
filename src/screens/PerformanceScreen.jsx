import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { fetchAllMatches, fetchPlayerTeams } from '../services/api';
import { getHistoryRecords, sameNameRecord, searchName, teamsForPlayer } from '../services/performance';
import PerformanceChart from '../components/PerformanceChart';

function PerformanceScreen() {
  // 1. Logic
  // Read the switches before asking for any saved matches.
  const flags = useOutletContext();
  const enabled = flags.player_performance || flags.team_performance;
  const includeAssisters = flags.player_performance && flags.performance_include_assisters;
  const splitByTeam = flags.player_performance && flags.player_team_filter;
  const matchByName = splitByTeam && flags.player_full_name_match;
  const [records, setRecords] = useState({ players: [], teams: [] });
  const [roster, setRoster] = useState([]);
  const [rosterError, setRosterError] = useState(false);
  const [status, setStatus] = useState('loading');
  const [params, setParams] = useSearchParams();

  // Load History once. Searching and changing tabs reuse these totals.
  useEffect(() => {
    if (!enabled) return;

    async function loadRecords() {
      try {
        const matches = await fetchAllMatches();
        const totals = getHistoryRecords(matches, includeAssisters, splitByTeam, matchByName);
        setRecords(totals);
      } catch {
        setStatus('error');
        return;
      }

      // Only full-name matching needs roster teams with no recorded events.
      if (matchByName) {
        try {
          const teams = await fetchPlayerTeams();
          setRoster(teams);
        } catch {
          setRosterError(true);
        }
      }
      setStatus('ready');
    }

    loadRecords();
  }, [enabled, includeAssisters, splitByTeam, matchByName]);

  let message = '';
  if (flags.loadFailed) message = 'Could not load settings. Refresh the page to try again.';
  else if (enabled === false) message = 'Both performance sheets are turned off.';
  else if (status === 'loading') message = 'Loading performance…';
  else if (status === 'error') message = 'Could not load saved matches. Refresh the page to try again.';

  // Teams open first. Use ?player for the player tab or ?team=&id=42 for team 42.
  const playersRequested = params.has('player') || !flags.team_performance;
  const showPlayers = Boolean(flags.player_performance && playersRequested);
  const showSearch = flags.performance_search;
  const showAssists = showPlayers && includeAssisters;

  // Edit the team and player display settings together here.
  let heading = 'Team';
  let list = records.teams;
  let showChart = flags.team_performance_chart;
  let showChartInitially = flags.show_team_chart_initially;
  let showList = flags.show_teams_initially;
  if (showPlayers) {
    heading = 'Player';
    list = records.players;
    showChart = flags.player_performance_chart;
    showChartInitially = flags.show_player_chart_initially;
    showList = flags.show_players_initially;
  }
  if (params.has('all')) showList = true;

  // Search by name, then use the ID to distinguish people with the same name.
  const type = heading.toLowerCase();
  const allLabel = 'All ' + type + 's';
  const searchLabel = 'Search by ' + type + ' name';
  let search = '';
  if (showSearch) search = params.get(type) || '';
  const query = searchName(search);
  const results = list.filter(item => searchName(item.name).includes(query));

  let selected;
  if (query && results.length === 1) {
    selected = results[0]; // Only one match. Open it automatically.
  } else if (params.has(type)) {
    const selectedId = params.get('id');
    selected = results.find(item => String(item.key) === selectedId);
  }

  const choosingName = !selected && results.length > 0;
  const showTable = choosingName && showList;
  const waitingForName = choosingName && !showList;
  let options = list;
  let firstOption = 'Select a ' + type;
  if (showList) firstOption = allLabel;
  if (!showList && !selected) options = results;
  let prompt = 'Search for a ' + type + ' or choose one from the dropdown.';
  if (query) prompt = 'Choose a matching ' + type + ' from the dropdown.';

  function openList() {
    setParams({ [type]: '', all: 'yes' });
  }

  function changeSearch(name) {
    // [type] becomes either { player: name } or { team: name }.
    setParams({ [type]: name }, { replace: true });
  }

  function chooseRecord(id) {
    const item = list.find(row => String(row.key) === id);
    if (!item) {
      changeSearch('');
      return;
    }
    let name = '';
    if (showSearch) name = item.name;
    setParams({ [type]: name, id });
  }

  // Show all of the selected player's matches unless a specific team is chosen.
  const showTeamFilter = showPlayers && splitByTeam && Boolean(selected);
  let record = selected;
  let playerTeams = [];
  let combined = null;
  if (showTeamFilter && matchByName) {
    // Automatic mode includes roster teams with no recorded events yet.
    playerTeams = teamsForPlayer(selected, roster);
  } else if (showTeamFilter) {
    // Manual mode combines names only when the user checks the box.
    combined = sameNameRecord(selected, records.players);
    if (combined && params.has('samePlayer')) record = combined;
    playerTeams = record.byTeam || [];
  }
  const selectedTeamId = params.get('playerTeam');
  const teamRecord = playerTeams.find(team => String(team.key) === selectedTeamId);
  if (teamRecord) record = teamRecord;
  const noRecord = teamRecord?.matches.length === 0;
  const showDetails = record && !noRecord;

  function linkRosters(checked) {
    const next = new URLSearchParams(params);
    next.delete('playerTeam');
    if (checked) next.set('samePlayer', 'yes');
    else next.delete('samePlayer');
    setParams(next, { replace: true });
  }

  function chooseTeam(teamId) {
    const next = new URLSearchParams(params);
    if (teamId) next.set('playerTeam', teamId);
    else next.delete('playerTeam');
    setParams(next, { replace: true });
  }

  // One row of the selected person's or team's history. A batch has one summary URL.
  function renderMatchRow(match) {
    let page = '/summary';
    let state = { matchId: match.matchId };
    if (match.batchId) {
      page = '/summary/batch/' + match.batchId;
      state = undefined;
    }
    let shirt = '—';
    if (match.number != null) shirt = '#' + match.number;

    return (
      <tr key={match.batchId || match.matchId}>
        <th scope="row">
          <Link to={page} state={state}>{match.title}</Link>
          <small>{new Date(match.date).toLocaleString()}</small>
        </th>
        {showPlayers && <td>{shirt}</td>}
        <td className="goals">{match.goals}</td>
        <td>{match.fouls}</td>
        {showAssists && <td>{match.assists}</td>}
      </tr>
    );
  }

  // 2. Screen (JSX)
  return (
    <main className="performance">
      <style>{performanceCss}</style>
      <Link className="performance-back" to="/predictions">‹ Match History</Link>
      <h1>Performance</h1>
      {message && <p className="performance-message" role="status">{message}</p>}
      {!message && (
        <section className="performance-sheet">
          <div className="sheet-switch" role="group" aria-label="Performance sheets">
            {flags.team_performance && (
              <button aria-pressed={!showPlayers} onClick={() => setParams({ team: '' })}>Team Performance</button>
            )}
            {flags.player_performance && (
              <button aria-pressed={showPlayers} onClick={() => setParams({ player: '' })}>Player Performance</button>
            )}
          </div>
          {showSearch && (
            <div className="record-controls">
              <div className="record-search">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
                </svg>
                <input type="search" aria-label={searchLabel}
                  placeholder={searchLabel} value={search}
                  onChange={event => changeSearch(event.target.value)} />
                {search && <button onClick={() => changeSearch('')}>Clear</button>}
              </div>
              <select aria-label={'Select a ' + type} value={selected?.key ?? ''}
                onChange={event => chooseRecord(event.target.value)}>
                <option value="">{firstOption}</option>
                {options.map(item => (
                  <option key={item.key} value={item.key}>
                    {item.name}{item.team && ' · ' + item.team}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!showSearch && selected && (
            <button className="record-name record-back" onClick={openList}>
              ‹ {allLabel}
            </button>
          )}

          {results.length === 0 && (
            <p className="performance-message" role="status">No matching {type} in saved history.</p>
          )}
          {waitingForName && (
            <div className="performance-message" role="status">
              {showSearch && <p>{prompt}</p>}
              {!showSearch && <button className="record-name" onClick={openList}>Show all {type}s</button>}
            </div>
          )}
          {combined && (
            <label className="player-team-filter">
              <input type="checkbox" checked={params.has('samePlayer')}
                onChange={event => linkRosters(event.target.checked)} />
              Include {combined.otherTeams.join(', ')} records with the same name for this player
            </label>
          )}
          {showTeamFilter && (
            <label className="player-team-filter">
              Filter by team
              <select aria-label="Filter by team" value={teamRecord?.key ?? ''}
                onChange={event => chooseTeam(event.target.value)}>
                <option value="">All teams</option>
                {playerTeams.map(team => (
                  <option key={team.key} value={team.key}>{team.team}</option>
                ))}
              </select>
            </label>
          )}
          {showTeamFilter && matchByName && rosterError && (
            <p className="record-note" role="alert">Could not load the roster. Only teams with saved events are available.</p>
          )}
          {noRecord && <p className="performance-message" role="status">No record found</p>}
          {/* Selected player or team. Each row opens that match's summary. */}
          {showDetails && (
            <div className="record-detail">
              <header className="record-heading">
                <div>
                  <h2>{record.name}</h2>
                  {record.team && <p>{record.team}</p>}
                </div>
                <dl className="record-totals">
                  <div><dt>Saved matches</dt><dd>{record.matches.length}</dd></div>
                  <div><dt>Goals</dt><dd>{record.goals}</dd></div>
                  <div><dt>Fouls committed</dt><dd>{record.fouls}</dd></div>
                  {showAssists && <div><dt>Assists</dt><dd>{record.assists}</dd></div>}
                </dl>
              </header>
              <div className="performance-table">
                {showChart && <PerformanceChart key={record.key} data={record.matches} />}
                <table aria-label={record.name + ' match history'}>
                  <thead>
                    <tr>
                      <th scope="col">Match</th>
                      {showPlayers && <th scope="col">Shirt</th>}
                      <th scope="col">Goals</th>
                      <th scope="col">Fouls committed</th>
                      {showAssists && <th scope="col">Assists</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {record.matches.map(renderMatchRow)}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* All results. Click a name to see that player's or team's matches. */}
          {showTable && (
            <div className="performance-table">
              {showChart && showChartInitially && (
                <PerformanceChart key={type} data={results} compare={heading} />
              )}
              <table aria-label={heading + ' records'}>
                <thead>
                  <tr>
                    <th scope="col">{heading}</th>
                    <th scope="col">Saved matches</th>
                    <th scope="col">Goals</th>
                    <th scope="col">Fouls committed</th>
                    {showAssists && <th scope="col">Assists</th>}
                  </tr>
                </thead>
                <tbody>
                  {results.map(item => (
                    <tr key={item.key}>
                      <th scope="row">
                        <button className="record-name" onClick={() => chooseRecord(String(item.key))}>
                          {item.name}
                          {item.team && <small>{item.team}</small>}
                        </button>
                      </th>
                      <td>{item.matches.length}</td>
                      <td className="goals">{item.goals}</td>
                      <td>{item.fouls}</td>
                      {showAssists && <td>{item.assists}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(showDetails || showTable) && (
            <p className="record-note">Totals use saved footage. Each History entry counts once, including repeat uploads.</p>
          )}
        </section>
      )}
    </main>
  );
}

// 3. Styles
// #region Styles
const performanceCss = `
/* Player and team performance */
.performance {
  max-width: 1000px;
  margin: auto;
  padding: clamp(18px, 4vw, 48px) 16px 48px;
}

.performance-back {
  font-size: 14px;
  font-weight: 600;
  color: #17612c;
}

.performance h1 {
  font-size: clamp(24px, 4vw, 32px);
  margin: 18px 0 22px;
}

.record-controls {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 12px;
  margin: 0 20px 16px;
}
.player-team-filter {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 0 20px 16px;
  font-size: 14px;
  font-weight: 600;
  color: #415146;
}
.player-team-filter select { flex: 1; max-width: 340px; }
.record-controls select, .player-team-filter select {
  min-width: 0;
  padding: 12px;
  font: inherit;
  color: var(--text-primary);
  background: rgb(255, 255, 255);
  border-radius: 12px;
  border: 1px solid #cedbd1;

}
.record-controls select,
.record-controls select::picker(select) {
  appearance: base-select;
}

.record-controls select option:hover {
  background-color: #13ec37;
  color: black;
}

.record-search {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid #cedbd1;
  color: #48604f;
}

.record-search input {
  flex: 1;
  min-width: 0;
  padding: 14px 0;
  font: inherit;
  color: var(--text-primary);
  border: 0;
  outline: none;
}
.record-search input::-webkit-search-cancel-button { display: none; }
.record-search:focus-within { outline: 2px solid #20773b; }
.record-search button { color: #17612c; padding: 8px 0; font-weight: 600; }

.performance-sheet, .performance-message {
  background: white;
  border: 1px solid #e1eae3;
  border-radius: 20px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04);
}

.performance-message { padding: 32px 16px; text-align: center; }
.performance-sheet .performance-message { border: none; box-shadow: none; }
.sheet-switch {
  display: flex;
  gap: 6px;
  margin: 20px;
  padding: 5px;
  background: var(--background-light);
  border-radius: 14px;
}

.sheet-switch button {
  flex: 1;
  padding: 12px 6px;
  font-size: 15px;
  font-weight: 600;
  border-radius: 10px;
  color: #526056;
}

.sheet-switch button[aria-pressed="true"] {
  background: var(--primary);
  color: var(--text-primary);
}

.record-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 22px;
  margin: 0 20px 8px;
  padding: 22px 24px;
  border-radius: 14px;
  background: #102b1c;
  color: white;
}
.record-heading h2 { font-size: 23px; overflow-wrap: anywhere; }
.record-heading p { color: #c8ded0; margin-top: 5px; }
.record-totals { display: flex; gap: 32px; text-align: center; }
.record-totals dt { color: #dbe9df; font-size: 13px; }
.record-totals dd { color: #65f884; font-size: 28px; font-weight: 700; }
.record-note {
  padding: 16px 20px 20px;
  color: #526056;
  font-size: 13px;
  line-height: 1.5;
}
.performance-table { padding: 0 20px; }
.performance-table table {
  width: 100%;
  border-collapse: collapse;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.performance-table th, .performance-table td {
  padding: 18px 12px;
  border-bottom: 1px solid #e7eee8;
}

.performance-table th:first-child { text-align: left; }
.performance-table thead th { color: #56665a; font-size: 13px; font-weight: 500; }
.performance-table th, .performance-table td { font-weight: 600; }
.performance-table .goals { color: #147031; }
.performance-table small {
  display: block;
  font-weight: 400;
  font-size: 13px;
  color: #526056;
  margin-top: 4px;
}
.record-name, .performance-table a {
  font: inherit;
  text-align: left;
  color: #17612c;
  overflow-wrap: anywhere;
}
.record-name:hover, .performance-table a:hover { text-decoration: underline; }
.record-back { margin: 0 20px 16px; font-weight: 600; }

@media (max-width: 760px) {
  .record-controls { grid-template-columns: minmax(0, 1fr); }
  .record-heading { flex-direction: column; margin-inline: 10px; padding: 18px 12px; gap: 14px; text-align: center; }
  .record-totals { width: 100%; gap: 6px; justify-content: space-evenly; }
  .record-totals div { display: flex; flex-direction: column; justify-content: flex-end; flex: 1; }
  .record-totals dt { font-size: 12px; }
}

@media (max-width: 600px) {
  .performance { padding-inline: 10px; }
  .record-controls { margin: 10px; }
  .player-team-filter { margin: 10px; }
  .sheet-switch { margin: 10px; }
  .sheet-switch button { font-size: 13px; }
  .performance-table { padding: 0 10px; }
  .performance-table table { table-layout: fixed; font-size: 13px; }
  .performance-table th, .performance-table td { padding: 13px 3px; overflow-wrap: anywhere; }
  .performance-table thead th { font-size: 11px; }
  .performance-table thead th:first-child { width: 38%; }
  .performance-table thead th:last-child { width: 25%; }
  .performance-table thead th:first-child:nth-last-child(5) { width: 32%; }
  .performance-table thead th:nth-child(5) { width: 17%; }
  .performance-table small { font-size: 11px; }
}
`;
// #endregion


export default PerformanceScreen;
