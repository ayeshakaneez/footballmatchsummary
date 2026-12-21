import { useEffect, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { fetchAllMatches, fetchPlayerTeams } from '../services/api';
import { getHistoryRecords, sameNameRecord, searchName, teamsForPlayer } from '../services/performance';

export default function PerformanceScreen() {
  // 1. Read the switches before asking for any saved matches.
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

  // 2. Load History once. Searching and changing tabs reuse these totals.
  useEffect(() => {
    if (!enabled) return;

    // A failed roster request still leaves saved performance available.
    async function loadRoster() {
      try {
        const teams = await fetchPlayerTeams();
        setRoster(teams);
      } catch {
        setRosterError(true);
      }
    }

    async function loadRecords() {
      try {
        const matches = await fetchAllMatches();
        const totals = getHistoryRecords(matches, includeAssisters, splitByTeam, matchByName);
        setRecords(totals);
        if (matchByName) await loadRoster();
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    }
    loadRecords();
  }, [enabled, includeAssisters, splitByTeam, matchByName]);

  let message = '';
  if (flags.loadFailed) message = 'Could not load settings. Refresh the page to try again.';
  else if (enabled === false) message = 'Both performance sheets are turned off.';
  else if (status === 'loading') message = 'Loading performance…';
  else if (status === 'error') message = 'Could not load saved matches. Refresh the page to try again.';

  // 3. Start on Teams unless only Players is enabled or the user clicked Players.
  let type = 'team';
  let list = records.teams;
  let showChart = flags.team_performance_chart;
  let showListInitially = flags.show_teams_initially;
  let showChartInitially = flags.show_team_chart_initially;

  const playersRequested = params.has('player') || !flags.team_performance;
  if (flags.player_performance && playersRequested) {
    type = 'player';
    list = records.players;
    showChart = flags.player_performance_chart;
    showListInitially = flags.show_players_initially;
    showChartInitially = flags.show_player_chart_initially;
  }

  const showPlayers = type === 'player';
  const allLabel = 'All ' + type + 's';
  const showSearch = flags.performance_search;
  const showAssists = showPlayers && includeAssisters;
  const showList = showListInitially || params.has('all');

  // 4. The URL stores the search and ID so Back can reopen the same record.
  // Example: /performance?player=Alex&id=9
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
    if (!item) return changeSearch('');
    const name = showSearch ? item.name : '';
    setParams({ [type]: name, id });
  }

  // 5. Show all of the selected player's matches unless a specific team is chosen.
  const showTeamFilter = showPlayers && splitByTeam && Boolean(selected);
  let allTeams = selected;
  let playerTeams = [];
  let combined = null;
  if (showTeamFilter && matchByName) {
    // Automatic mode includes roster teams with no recorded events yet.
    playerTeams = teamsForPlayer(selected, roster);
  } else if (showTeamFilter) {
    // Manual mode combines names only when the user checks the box.
    combined = sameNameRecord(selected, records.players);
    if (combined && params.has('samePlayer')) allTeams = combined;
    playerTeams = allTeams.byTeam || [];
  }
  const selectedTeamId = params.get('playerTeam');
  const teamRecord = playerTeams.find(team => String(team.key) === selectedTeamId);
  const displayedRecord = teamRecord || allTeams;
  const noRecord = teamRecord?.matches.length === 0;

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

  return (
    <main className="performance">
      <Link className="performance-back" to="/predictions">‹ Match History</Link>
      <h1>Performance</h1>
      {message ? <p className="performance-message" role="status">{message}</p> : (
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
                <option value="">{showList ? allLabel : 'Select a ' + type}</option>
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
          {selected && !noRecord && (
            <RecordDetails record={displayedRecord} showPlayers={showPlayers} showAssists={showAssists} showChart={showChart} />
          )}
          {showTable && (
            <RecordList results={results} type={type} chooseRecord={chooseRecord}
              showChart={showChart && showChartInitially} showAssists={showAssists} />
          )}
          {(selected || showTable) && !noRecord && (
            <p className="record-note">Totals use saved footage. Each History entry counts once, including repeat uploads.</p>
          )}
        </section>
      )}
    </main>
  );
}

// Edit here for the comparison table. Each row opens one player or team.
function RecordList({ results, type, chooseRecord, showChart, showAssists }) {
  const heading = type === 'player' ? 'Player' : 'Team';
  return (
    <div className="performance-table">
      {showChart && <PerformanceChart key={type} rows={results} type={type} />}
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
  );
}

// Edit here for the selected player or team. Each row opens one match.
function RecordDetails({ record, showPlayers, showAssists, showChart }) {
  function matchLink(match) {
    if (match.batchId) {
      return <Link to={'/summary/batch/' + match.batchId}>{match.title}</Link>;
    }
    return <Link to="/summary" state={{ matchId: match.matchId }}>{match.title}</Link>;
  }

  return (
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
        {showChart && <PerformanceChart key={record.key} rows={record.matches} type="match" />}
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
            {record.matches.map(match => (
              <tr key={match.batchId || match.matchId}>
                <th scope="row">
                  {matchLink(match)}
                  <small>{new Date(match.date).toLocaleString()}</small>
                </th>
                {showPlayers && <td>{match.number == null ? '—' : '#' + match.number}</td>}
                <td className="goals">{match.goals}</td>
                <td>{match.fouls}</td>
                {showAssists && <td>{match.assists}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// A comparison uses players or teams. A single record shows the same bars by match.
export function PerformanceChart({ rows, type }) {
  // Edit here to change how many rows appear before clicking Show all.
  const rowLimit = 5;
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) return null;

  // Show the most recorded goals and fouls first. Leave the table in its original order.
  const items = [...rows];
  if (type !== 'match') {
    items.sort((first, second) => {
      const firstTotal = first.goals + first.fouls;
      const secondTotal = second.goals + second.fouls;
      return secondTotal - firstTotal;
    });
  }
  const visible = showAll ? items : items.slice(0, rowLimit);

  // Use one scale for both colours. Start at 1 so zero counts are safe.
  let maximum = 1;
  for (const item of items) {
    maximum = Math.max(maximum, item.goals, item.fouls);
  }

  const titles = { team: 'Team comparison', player: 'Player comparison', match: 'Match breakdown' };
  return (
    <section className="performance-chart" aria-label="Goals and fouls chart">
      <header>
        <h2>{titles[type]}</h2>
        <div className="chart-legend">
          <span className="goal-bar">Goals</span>
          <span className="foul-bar">Fouls</span>
        </div>
      </header>
      {visible.map(item => (
        <div className="chart-row" key={item.key ?? item.batchId ?? item.matchId}>
          <div className="chart-label">
            {item.name || item.title}
            {item.team && <small>{item.team}</small>}
            {item.date && <small>{new Date(item.date).toLocaleString()}</small>}
          </div>
          <div>
            <Bar label="Goals" value={item.goals} maximum={maximum} />
            <Bar label="Fouls" value={item.fouls} maximum={maximum} />
          </div>
        </div>
      ))}
      {items.length > rowLimit && (
        <button aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : 'Show all (' + items.length + ')'}
        </button>
      )}
    </section>
  );
}

function Bar({ label, value, maximum }) {
  const width = (value / maximum) * 100;
  return (
    <div className="chart-bar" role="img" aria-label={label + ' ' + value}>
      <div className="bar-track">
        <div className={label === 'Goals' ? 'goal-bar' : 'foul-bar'} style={{ width: width + '%' }} />
      </div>
      <strong>{value}</strong>
    </div>
  );
}
