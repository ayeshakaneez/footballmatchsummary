import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { fetchAllMatches, fetchPlayerTeams, requestPerformanceSummary } from '../services/api';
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

  // A match card can open one team. Refresh and Back can reopen this page's choices.
  const startingTeamId = useLocation().state?.teamId;
  const [start] = useState(() => window.history.state?.performance || {
    tab: 'team', selectedKey: startingTeamId,
  });

  // One record for Match breakdown, a list of records for Comparison.
  const [selected, setSelected] = useState(null);
  const [picked, setPicked] = useState([]);
  const [tab, setTab] = useState(start.tab);
  const [comparison, setComparison] = useState(start.comparison || false);
  const [showAll, setShowAll] = useState(start.showAll || false);
  const [search, setSearch] = useState(start.search || '');

  // These two choices apply only to Player Performance.
  const [samePlayer, setSamePlayer] = useState(start.samePlayer || false);
  const [teamFilter, setTeamFilter] = useState(start.teamFilter || '');

  const [menuOpen, setMenuOpen] = useState(false);
  const [compareSearch, setCompareSearch] = useState('');
  const [openTable, setOpenTable] = useState('');

  // Load History once. Searching and changing tabs reuse these totals.
  useEffect(() => {
    if (!enabled) return;

    let active = true;
    async function loadRecords() {
      try {
        const matches = await fetchAllMatches();
        if (!active) return;
        const totals = getHistoryRecords(matches, includeAssisters, splitByTeam, matchByName);
        setRecords(totals);
        // Restore from fresh records only when the screen opens.
        const names = start.tab === 'player' ? totals.players : totals.teams;
        const canRestore = start.tab === 'player' ? flags.player_performance : flags.team_performance;
        if (canRestore && start.selectedKey != null) {
          const previous = names.find(item => item.key === start.selectedKey);
          setSelected(previous || null);
        }
        if (canRestore && start.picks?.length) {
          const choices = [];
          for (const key of start.picks) {
            const item = names.find(row => row.key === key);
            if (item) choices.push(item);
          }
          setPicked(choices);
        }
      } catch {
        if (active) setStatus('error');
        return;
      }

      // Only full-name matching needs roster teams with no recorded events.
      if (matchByName) {
        try {
          const teams = await fetchPlayerTeams();
          if (active) setRoster(teams);
        } catch {
          if (active) setRosterError(true);
        }
      }
      if (active) setStatus('ready');
    }

    loadRecords();
    return () => { active = false; };
  }, [enabled, includeAssisters, splitByTeam, matchByName, flags.team_performance, flags.player_performance, start]);

  let message = '';
  if (flags.loadFailed) message = 'Could not load settings. Refresh the page to try again.';
  else if (enabled === false) message = 'Both performance sheets are turned off.';
  else if (status === 'loading') message = 'Loading performance…';
  else if (status === 'error') message = 'Could not load saved matches. Refresh the page to try again.';

  // Open Teams first unless only Player Performance is enabled.
  const showPlayers = flags.player_performance && (tab === 'player' || !flags.team_performance);
  const comparing = flags.performance_comparison && comparison;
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
  if (showAll) showList = true;

  const type = heading.toLowerCase();
  const allLabel = 'All ' + type + 's';
  const searchLabel = 'Search by ' + type + ' name';

  // A new name starts with all teams and a closed match table.
  function resetFilters() {
    setTeamFilter('');
    setSamePlayer(false);
    setOpenTable('');
  }

  // The dropdown and the table both send the whole record here.
  function chooseRecord(item) {
    setSelected(item);
    setComparison(false);
    setShowAll(item === null);
    setSearch('');
    setMenuOpen(false);
    resetFilters();
  }

  function filterNames(value) {
    const query = searchName(value);
    if (!query) return list;
    return list.filter(item => searchName(item.name).includes(query));
  }

  function changeSearch(value) {
    setMenuOpen(true);
    if (comparing) {
      setCompareSearch(value);
      return;
    }

    // Typing just one matching name opens it without a click.
    setSearch(value);
    const matches = filterNames(value);
    if (searchName(value) && matches.length === 1) setSelected(matches[0]);
    else setSelected(null);
    setShowAll(false);
    resetFilters();
  }

  function changeView(nextType, compare) {
    if (type === nextType && comparing === compare) return;
    setTab(nextType);
    setComparison(compare);
    setMenuOpen(false);
    setOpenTable('');
    setCompareSearch('');

    // Switching between Teams and Players clears the previous sheet.
    // Switching to Comparison on the same sheet keeps the breakdown.
    if (nextType !== type) {
      setSelected(null);
      setSearch('');
      setShowAll(false);
      resetFilters();
    }

    if (compare) {
      // Start with the current record, then fill up to three places.
      const names = nextType === 'player' ? records.players : records.teams;
      const ranked = names.slice().sort((a, b) => (b.goals + b.fouls) - (a.goals + a.fouls));
      const firstPicks = [];
      if (nextType === type && selected) firstPicks.push(selected);
      for (const item of ranked) {
        if (firstPicks.length === 3) break;
        if (!firstPicks.includes(item)) firstPicks.push(item);
      }
      setPicked(firstPicks);
    }
  }

  // Tick a name to add it. Untick it or click its chip to remove it.
  function togglePick(item) {
    if (picked.includes(item)) {
      setPicked(picked.filter(row => row !== item));
    } else {
      setPicked([...picked, item]);
    }
  }

  function nameAndTeam(item) {
    if (item.team) return item.name + ' · ' + item.team;
    return item.name;
  }

  function chipName(item) {
    if (!showPlayers) return item.name;
    const lastName = item.name.split(' ').at(-1);
    const sameSurname = picked.filter(player => player.name.split(' ').at(-1) === lastName);
    if (sameSurname.length > 1) return nameAndTeam(item);
    return lastName;
  }

  const results = showSearch ? filterNames(search) : list;
  let options = results;
  let inputValue = search;
  if (comparing) {
    options = showSearch ? filterNames(compareSearch) : list;
    inputValue = compareSearch;
  } else if (selected && !menuOpen) {
    inputValue = nameAndTeam(selected);
  }

  // Show all of the selected player's matches unless a specific team is chosen.
  const showTeamFilter = !comparing && showPlayers && splitByTeam && Boolean(selected);
  let record = selected;
  let playerTeams = [];
  let combined = null;
  if (showTeamFilter && matchByName) {
    // Automatic mode includes roster teams with no recorded events yet.
    playerTeams = teamsForPlayer(selected, roster);
  } else if (showTeamFilter) {
    // Manual mode combines names only when the user checks the box.
    combined = sameNameRecord(selected, records.players);
    if (combined && samePlayer) record = combined;
    playerTeams = record.byTeam || [];
  }
  // The team dropdown supplies a text value. A blank value means All teams.
  const teamRecord = playerTeams.find(team => String(team.key) === teamFilter);
  if (teamRecord) record = teamRecord;
  const noRecord = teamRecord?.matches.length === 0;
  const showDetails = !comparing && record && !noRecord;

  function linkRosters(checked) {
    setSamePlayer(checked);
    setTeamFilter('');
  }

  // The overview and comparison share the same totals table.
  const overview = !comparing && !selected && showList && results.length > 0;
  const tableRows = comparing ? picked : results;
  const graphEnabled = showChart && (flags.performance_line_graph || flags.performance_bar_graph);
  const showTotalsGraph = graphEnabled && (comparing || showChartInitially);
  const tableKey = type + ':' + selected?.key + ':' + record?.key + ':' + samePlayer;
  const tableVisible = openTable === tableKey;

  // Send only the selection. The backend totals every saved match, including hidden rows.
  let overallSummary = null;
  if (flags.performance_summary && (showDetails || (comparing && picked.length > 0))) {
    const selection = { performance_type: type, view_type: 'breakdown', keys: [] };
    if (comparing) {
      selection.view_type = 'comparison';
      selection.keys = picked.map(item => String(item.key)).sort();
    } else {
      selection.keys = [String(selected.key)];
      if (teamRecord) selection.team_key = String(teamRecord.key);
      if (combined && samePlayer) {
        selection.same_player = true;
        selection.keys = [searchName(selected.name)];
      }
    }
    // Only changing the selection resets the paragraph. Changing graphs does not.
    const selectionJson = JSON.stringify(selection);
    overallSummary = (
      <OverallSummary key={selectionJson} selectionJson={selectionJson} save={flags.save_performance_summary} />
    );
  }

  // For Refresh or Back, remember just the choices in this browser history entry.
  // This does not change the address or store the match results.
  useEffect(() => {
    if (status !== 'ready') return;
    const choices = {
      tab: type, comparison: comparing, selectedKey: selected?.key,
      picks: comparing ? picked.map(item => item.key) : [],
      search, showAll, teamFilter, samePlayer,
    };
    window.history.replaceState({ ...window.history.state, performance: choices }, '');
  }, [status, type, comparing, selected, picked, search, showAll, teamFilter, samePlayer]);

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
        <td className="fouls">{match.fouls}</td>
        {showAssists && <td>{match.assists}</td>}
      </tr>
    );
  }

  // 2. Screen
  return (
    <main className="performance">
      <style>{performanceCss}</style>
      <Link className="performance-back" to="/predictions">
        <svg aria-hidden="true" viewBox="0 0 20 20"><path d="m13 3-7 7 7 7" /></svg>
        Match History
      </Link>
      <h1>Performance</h1>
      {message && <p className="performance-message" role="status">{message}</p>}
      {!message && (
        <section className="performance-sheet" data-view={comparing ? 'comparison' : 'breakdown'}>
          <div className="perf-toolbar">
            <div className="perf-switch" role="group" aria-label="Performance sheets">
              {flags.team_performance && (
                <button aria-pressed={!showPlayers} onClick={() => changeView('team', comparing)}>Team Performance</button>
              )}
              {flags.player_performance && (
                <button aria-pressed={showPlayers} onClick={() => changeView('player', comparing)}>Player Performance</button>
              )}
            </div>

            {flags.performance_comparison && (
              <div className="perf-switch view-switch" role="group" aria-label="Performance view">
                <button aria-pressed={!comparing} onClick={() => changeView(type, false)}>Match breakdown</button>
                <button aria-pressed={comparing} onClick={() => changeView(type, true)}>Comparison</button>
              </div>
            )}
          </div>

          {/* Choose one name in Match breakdown, or tick several in Comparison. */}
          {(showSearch || comparing) && (
            <div className="perf-picker"
              onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
              }}
              onKeyDown={event => {
                if (event.key === 'Escape') setMenuOpen(false);
              }}>
              {comparing && (
                <div className="perf-picks">
                  <button className="pick-title" aria-expanded={menuOpen || !showSearch}
                    disabled={!showSearch} onClick={() => setMenuOpen(!menuOpen)}>
                    {heading}s to compare
                  </button>
                  <div className="perf-chips">
                    {picked.map(item => (
                      <button key={item.key} title={nameAndTeam(item)} aria-label={'Remove ' + item.name}
                        onClick={() => togglePick(item)}>
                        {chipName(item)} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                    {!picked.length && <span>Choose {type}s</span>}
                  </div>
                  {showSearch && (
                    <button className="perf-caret" aria-label={'Select ' + type + 's to compare'}
                      aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} />
                  )}
                </div>
              )}
              {showSearch && (!comparing || menuOpen) && (
                <div className="perf-search">
                  <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7.5" /><path d="m16 16 6 6" /></svg>
                  <input type="search" aria-label={searchLabel} placeholder={searchLabel} title={inputValue || searchLabel}
                    value={inputValue} autoComplete="off"
                    onFocus={() => setMenuOpen(true)} onClick={() => setMenuOpen(true)}
                    onChange={event => changeSearch(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && options.length === 1) {
                        if (comparing) togglePick(options[0]);
                        else chooseRecord(options[0]);
                      }
                    }} />
                  {!comparing && (
                    <button className="perf-caret" aria-label={'Select a ' + type}
                      aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} />
                  )}
                </div>
              )}
              {(menuOpen || !showSearch) && (
                <div className="perf-options" onMouseDown={event => event.preventDefault()}>
                  {!comparing && (selected || showList) && (
                    <button onClick={() => chooseRecord(null)}>{allLabel}</button>
                  )}
                  {options.map(item => comparing ? (
                    <label key={item.key}>
                      <input type="checkbox" checked={picked.includes(item)} onChange={() => togglePick(item)} />
                      {nameAndTeam(item)}
                    </label>
                  ) : (
                    <button key={item.key} aria-pressed={selected === item} onClick={() => chooseRecord(item)}>
                      {nameAndTeam(item)}
                    </button>
                  ))}
                  {!options.length && <p>No matching {type} in saved history.</p>}
                </div>
              )}
            </div>
          )}

          {!comparing && !showSearch && selected && (
            <button className="perf-text-button" onClick={() => chooseRecord(null)}>‹ {allLabel}</button>
          )}
          {!comparing && !selected && !overview && (
            <div className="performance-message" role="status">
              {!results.length ? <p>No matching {type} in saved history.</p> : (
                <>
                  <p>Choose a {type} to see goals and fouls for each saved match.</p>
                  {!showSearch && <button className="perf-text-button" onClick={() => chooseRecord(null)}>Show all {type}s</button>}
                </>
              )}
            </div>
          )}
          {combined && (
            <label className="player-link">
              <input type="checkbox" checked={samePlayer}
                onChange={event => linkRosters(event.target.checked)} />
              Include {combined.otherTeams.join(', ')} records with the same name for this player
            </label>
          )}
          {showTeamFilter && (
            <label className="player-team-filter">
              Filter by team
              <select aria-label="Filter by team" value={teamRecord?.key ?? ''}
                onChange={event => setTeamFilter(event.target.value)}>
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

          {showDetails && (
            <>
              <header className="record-heading">
                <h2>{record.name} {record.team && <span>{record.team}</span>}</h2>
                <dl>
                  <div><dt>Saved matches</dt><dd>{record.matches.length}</dd></div>
                  <div><dt>Goals</dt><dd>{record.goals}</dd></div>
                  <div><dt>Fouls committed</dt><dd>{record.fouls}</dd></div>
                  {showAssists && <div><dt>Assists</dt><dd>{record.assists}</dd></div>}
                </dl>
              </header>
              {(graphEnabled || flags.performance_match_table || overallSummary) && (
                <div className="perf-panel">
                  {graphEnabled && (
                    <PerformanceChart key={tableKey} data={record.matches}
                      lineGraph={flags.performance_line_graph} barGraph={flags.performance_bar_graph} />
                  )}
                  {overallSummary}
                  {flags.performance_match_table && (
                    <button className="perf-text-button" aria-expanded={tableVisible}
                      onClick={() => setOpenTable(tableVisible ? '' : tableKey)}>
                      {tableVisible ? 'Hide match table' : 'Show match table'}
                    </button>
                  )}
                </div>
              )}
              {flags.performance_match_table && tableVisible && (
                <div className="performance-table">
                  <table aria-label={record.name + ' match history'}>
                    <thead>
                      <tr>
                        <th scope="col">Match</th>
                        {showPlayers && <th scope="col">Shirt</th>}
                        <th scope="col">Goals</th>
                        <th scope="col">Fouls</th>
                        {showAssists && <th scope="col">Assists</th>}
                      </tr>
                    </thead>
                    <tbody>{record.matches.map(renderMatchRow)}</tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {comparing && !picked.length && (
            <p className="performance-message" role="status">Select {type}s above to compare their saved results.</p>
          )}
          {(overview || (comparing && picked.length > 0)) && (
            <>
              {(showTotalsGraph || overallSummary) && (
                <div className="perf-panel perf-compare">
                  {showTotalsGraph && (
                    <PerformanceChart key={type + (comparing ? ':compare' : ':overview')}
                      compare={heading} data={tableRows} overview={overview}
                      lineGraph={flags.performance_line_graph} barGraph={flags.performance_bar_graph} />
                  )}
                  {overallSummary}
                </div>
              )}
              <div className="performance-table">
                <table aria-label={heading + (comparing ? ' comparison' : ' records')}>
                  <thead>
                    <tr>
                      <th scope="col">{heading}</th>
                      <th scope="col">Matches</th>
                      <th scope="col">Goals</th>
                      <th scope="col">Fouls</th>
                      {showAssists && <th scope="col">Assists</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map(item => (
                      <tr key={item.key}>
                        <th scope="row">
                          <button onClick={() => chooseRecord(item)}>
                            {item.name}
                            {item.team && <small>{item.team}</small>}
                          </button>
                        </th>
                        <td>{item.matches.length}</td>
                        <td className="goals">{item.goals}</td>
                        <td className="fouls">{item.fouls}</td>
                        {showAssists && <td>{item.assists}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {(showDetails || overview || (comparing && picked.length > 0)) && (
            <p className="record-note">Each saved match counts once. Repeat uploads count as separate matches.</p>
          )}
        </section>
      )}
    </main>
  );
}

export default PerformanceScreen;

// All four Performance views use this same button and paragraph.
function OverallSummary({ selectionJson, save }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(save ? 'reading' : '');
  const [error, setError] = useState('');

  // Opening the screen reads the saved paragraph without calling Gemma.
  useEffect(() => {
    if (!save) return;
    const controller = new AbortController();

    async function loadSummary() {
      try {
        const saved = await requestPerformanceSummary('read', selectionJson, controller.signal);
        if (!controller.signal.aborted) setResult(saved);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) setBusy('');
      }
    }

    loadSummary();
    return () => controller.abort();
  }, [selectionJson, save]);

  async function generateSummary() {
    setBusy('writing');
    setError('');
    try {
      const paragraph = await requestPerformanceSummary('generate', selectionJson);
      setResult(paragraph);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  let label = 'Generate Overall Summary';
  if (busy === 'reading') label = 'Checking saved summary…';
  else if (busy === 'writing') label = 'Generating summary…';
  else if (result?.outdated) label = 'Generate Updated Summary';
  else if (result?.summary) label = 'Regenerate Summary';

  return (
    <section className="perf-summary" aria-label="Overall summary" aria-live="polite">
      {result?.summary && (
        <div className="perf-paragraph">
          <h3>{result.outdated ? 'Previous summary' : 'Overall summary'}</h3>
          {result.outdated && <p className="perf-stale">Saved match data has changed. This summary is out of date.</p>}
          <p>{result.summary}</p>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={Boolean(busy)} onClick={generateSummary}>{label}</button>
    </section>
  );
}

// 3. Styles
const performanceCss = `
.performance { max-width: 824px; margin: auto; padding: 22px 20px 28px; color: #081a0e; }
.performance button, .performance input, .performance select { font: inherit; color: inherit; }
.performance :focus-visible { outline: 3px solid #0b723b; outline-offset: 2px; }
.performance-back { display: inline-flex; align-items: center; font-weight: 700; gap: 4px; }
.performance-back svg, .perf-search svg { width: 20px; height: 20px; stroke: currentColor; stroke-width: 2.7; fill: none; }
.performance h1 { font-size: clamp(32px, 5vw, 42px); font-weight: 800; letter-spacing: -.04em; margin: 5px 0 14px; }
.performance-sheet { display: flex; flex-direction: column; gap: 14px; }
.perf-switch { display: flex; border-radius: 10px; background: #e7e8ea; }
.perf-switch button { flex: 1; min-width: 0; min-height: 42px; padding: 7px 5px; display: flex; align-items: center; justify-content: center; gap: 7px; font-weight: 700; font-size: clamp(14px, 2.2vw, 17px); letter-spacing: -.02em; background: #e7e8ea; color: #262628; border-radius: 9px; }
.perf-switch button:hover { background: #dce5de; }
.perf-switch button[aria-pressed="true"] { color: white; background: #008d22; }
.perf-switch.view-switch { gap: 6px; background: none; }
.view-switch button[aria-pressed="true"], .perf-compare .graph-switch button[aria-pressed="true"] { background: #005321; }
.perf-panel, .performance-table, .performance-message { border-radius: 13px; background: white; border: 1px solid #d0d9d3; }
.perf-panel { padding: 15px; }
.performance-message { padding: 24px 15px; text-align: center; color: #405847; line-height: 1.5; font-size: 15px; }
.performance .perf-text-button { display: block; min-height: 40px; margin: 3px auto 0; padding: 6px 15px; font-size: 17px; color: #063918; font-weight: 700; }
.perf-text-button:hover, .performance-table :is(button, a):hover { text-decoration: underline; color: #007927; }
.record-note { text-align: center; color: #506056; font-size: 13px; }
.perf-summary { display: grid; gap: 12px; padding: 3px; }
.performance-chart + .perf-summary { margin-top: 10px; }
.perf-paragraph { padding: 15px; background: #eef9ef; border: 1px solid #c4e6ca; border-radius: 10px; }
.perf-paragraph h3 { margin-bottom: 6px; font-size: 17px; color: #00461b; }
.perf-summary p { font-size: 15px; line-height: 1.6; overflow-wrap: anywhere; }
.perf-summary .perf-stale, .perf-summary [role=alert] { color: #8c4100; margin-bottom: 6px; font-weight: 600; }
.perf-summary button { min-height: 44px; background: #005321; color: white; border-radius: 9px; font-size: 15px; padding: 10px; font-weight: 700; }
.perf-summary button:hover { background: #006e2c; }
.perf-summary button:disabled { background: #e3eee6; color: #245339; cursor: wait; }

/* Team and player pickers */
.perf-picker, .player-team-filter select { border: 1px solid #859289; background: white; border-radius: 10px; }
.perf-picker { position: relative; }
.perf-picker:focus-within { border-color: #008d22; box-shadow: 0 0 0 1px #008d22; }
.perf-search { display: flex; gap: 12px; padding-left: 14px; align-items: center; }
.perf-search input { min-width: 0; flex: 1; min-height: 45px; background: transparent; border: none; font-weight: 650; outline: none !important; }
.perf-search input::placeholder { font-weight: 450; }
.perf-search input:not(:focus) { text-overflow: ellipsis; }
.perf-search input:not(:focus)::-webkit-search-cancel-button { display: none; }
.perf-caret { display: grid; place-items: center; width: 44px; height: 44px; }
.perf-caret::before { content: ''; border-right: 2.5px solid; border-bottom: 2.5px solid; width: 9px; height: 9px; transform: translateY(-2px) rotate(45deg); }
.perf-caret[aria-expanded=true]::before { transform: translateY(2px) rotate(225deg); }
.perf-options { position: absolute; top: calc(100% + 5px); left: 0; width: 100%; z-index: 4; background: white; border-radius: 10px; border: 1px solid #c6d2c8; max-height: min(284px, 37vh); overflow-y: auto; box-shadow: 0 8px 22px #10281618; }
.perf-options > * { width: 100%; display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 9px 14px; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.perf-options :is(button,label):hover, .perf-options [aria-pressed=true] { background: #dcf9df; }
.performance input[type=checkbox] { accent-color: #008727; width: 18px; height: 18px; flex: none; }
.perf-picks { padding: 6px 44px 10px 12px; }
.perf-picks .pick-title { text-align: left; width: 100%; font-weight: 700; margin: 0 0 6px; }
.perf-picks .perf-caret { position: absolute; right: 0; top: 15px; }
.perf-chips { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.perf-chips button { background: #cff8d4; border-radius: 7px; padding: 4px 9px; display: flex; gap: 7px; align-items: center; font-size: 14px; font-weight: 600; text-align: left; overflow-wrap: anywhere; max-width: 100%; }
.perf-chips button:hover { background: #aff0ba; }
.perf-chips button span { font-size: 20px; line-height: 1; }
.perf-picks:has(.pick-title:disabled) + .perf-options { position: static; border: none; border-top: 1px solid #d0d9d3; box-shadow: none; }
.player-team-filter, .player-link { display: flex; align-items: center; font-size: 15px; font-weight: 600; gap: 12px; }
.player-team-filter select { flex: 1; min-width: 0; padding: 8px; margin-left: auto; max-width: 61%; }
.player-link { font-size: 14px; font-weight: 450; }

/* Totals and tables */
.record-heading { background: #00461b; color: white; padding: 13px 17px 16px; border-radius: 13px; }
.record-heading h2 { font-size: clamp(23px, 4vw, 30px); font-weight: 800; letter-spacing: -.03em; overflow-wrap: anywhere; }
.record-heading h2 span { font-size: .72em; font-weight: 450; letter-spacing: normal; }
.record-heading dl { display: flex; margin-top: 9px; }
.record-heading dl div { flex: 1; display: flex; flex-direction: column-reverse; justify-content: flex-end; align-items: center; text-align: center; min-width: 0; }
.record-heading dl div + div { border-left: 1px solid #ffffff75; }
.record-heading dd { color: #b5ffad; font-weight: 800; font-size: clamp(32px, 5vw, 40px); line-height: 1.1; }
.record-heading dt { font-weight: 650; line-height: 1.2; font-size: 15px; }
.performance-table { overflow-x: auto; }
.performance-table table { width: 100%; border-collapse: collapse; font-size: 15px; text-align: center; }
.performance-table thead { background: #eaebec; }
.performance-table th, .performance-table td { padding: 10px 12px; }
.performance-table th:first-child { text-align: left; width: 45%; min-width: 96px; overflow-wrap: anywhere; }
.performance-table tr + tr { border-top: 1px solid #d5dcd7; }
.performance-table button { text-align: left; }
.performance-table small { display: block; color: #546258; font-size: 12px; font-weight: 450; margin-top: 2px; }
.performance-table .goals { color: #00851b; font-weight: 800; }
.performance-table .fouls { color: #d76800; font-weight: 800; }

/* Keep the phone layout stacked. On a computer, use the full page width. */
.perf-toolbar { display: contents; }
@media (min-width: 651px) {
  .performance {
    max-width: 1600px;
    padding: 20px 3.2% 17px;
    font-size: 14px;
    line-height: 1.4;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 15px;
  }
  .performance > *, .performance-sheet > * { grid-column: 1 / -1; min-width: 0; }
  .performance-back { justify-self: start; font-size: 13px; font-weight: 650; }
  .performance-back svg { width: 15px; height: 15px; }
  .performance h1 { grid-area: 2 / 1; font-size: clamp(28px, 3.6vw, 38px); line-height: 1.25; margin: 6px 0 2px; }

  /* The search and optional player team filter sit beside the page title. */
  .performance-sheet[data-view="breakdown"] { display: contents; }
  .performance-sheet[data-view="breakdown"] > * { margin-top: 16px; }
  .performance-sheet[data-view="breakdown"] .perf-picker {
    grid-area: 2 / 2 / 3 / -1;
    justify-self: end;
    margin-top: 4px;
    width: min(310px, 100%);
  }
  .performance-sheet:has(.player-team-filter) .perf-picker { grid-column-end: 3; }
  .performance-sheet[data-view="breakdown"] .player-team-filter {
    grid-area: 2 / 3;
    margin-top: 4px;
    gap: 8px;
    font-weight: 550;
    font-size: 13px;
    white-space: nowrap;
  }
  .player-team-filter select { max-width: min(18vw, 230px); min-height: 42px; padding: 8px 7px; }
  .perf-picker, .player-team-filter select { border-color: #a5b6ab; border-radius: 9px; }
  .perf-search { padding-left: 13px; gap: 9px; }
  .perf-search svg { width: 18px; height: 18px; }
  .perf-search input { min-height: 40px; font-weight: 600; }
  .perf-caret { width: 36px; height: 40px; }
  .perf-caret::before { width: 8px; height: 8px; }

  /* Team / player on the left, breakdown / comparison on the right. */
  .perf-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .perf-toolbar .perf-switch { background: #e7e8ea; gap: 3px; border-radius: 9px; }
  .perf-switch button { flex: auto; font-size: 14px; font-weight: 650; padding: 9px 17px; min-height: 39px; white-space: nowrap; }
  .record-heading { display: flex; align-items: center; padding: 16px 22px; }
  .record-heading h2 { flex: 1.45; font-size: clamp(20px, 2.5vw, 28px); line-height: 1.25; padding-right: 12px; }
  .record-heading h2 span { display: block; margin-top: 3px; font-size: 14px; }
  .record-heading dl { flex: 3; margin: 0; }
  .record-heading dl:has(div:nth-child(4)) { flex: 4; }
  .record-heading dl div { gap: 3px; padding: 0 7px; }
  .record-heading dl div, .record-heading dl div + div { border-left: 1px solid #ffffff60; }
  .record-heading dd { font-size: clamp(27px, 3.5vw, 36px); line-height: 1.05; }
  .record-heading dt { font-size: 13px; font-weight: 600; line-height: 1.4; }

  /* In Comparison the graph goes on the left, with selections and totals on the right. */
  .performance-sheet[data-view="comparison"] { margin-top: 16px; gap: 16px; }
  .performance-sheet[data-view="comparison"]:has(.perf-compare) {
    display: grid;
    grid-template-columns: minmax(0, 1.58fr) minmax(300px, 1fr);
    grid-template-rows: auto auto auto 1fr;
    align-items: start;
    row-gap: 0;
  }
  .performance-sheet[data-view="comparison"]:has(.perf-compare) .perf-toolbar { margin-bottom: 16px; }
  .performance-sheet[data-view="comparison"] .perf-compare { grid-area: 2 / 1 / 5 / 2; }
  .performance-sheet[data-view="comparison"]:has(.perf-compare) .perf-picker { grid-area: 2 / 2; margin-bottom: 14px; }
  .performance-sheet[data-view="comparison"]:has(.perf-compare) .performance-table { grid-area: 3 / 2; }
  .performance-sheet[data-view="comparison"] .perf-picker { border-color: #d0d9d3; border-radius: 13px; }
  .perf-picks { padding: 13px 14px; }
  .perf-picks .pick-title { min-height: 25px; padding-right: 30px; margin-bottom: 8px; }
  .perf-picks .perf-caret { top: 5px; right: 5px; }
  .perf-chips button { font-size: 12px; padding: 5px 8px; border-radius: 6px; }
  .perf-chips button span { font-size: 16px; }
  .performance-table table { font-size: 13px; }
  .performance-table th, .performance-table td { padding: 12px 8px; }
  .performance-table th:first-child { padding-left: 14px; }
  .performance-table button { min-height: 26px; }
  .performance-table small { font-size: 11px; }

  /* Use one wide graph, with its controls in the top right and actions below. */
  .perf-panel { display: grid; grid-template-columns: minmax(0, 1fr) auto; padding: 16px 20px; }
  .performance .performance-chart { grid-column: 1 / -1; min-width: 0; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; column-gap: 10px; }
  .performance .performance-chart h2 { font-size: 21px; margin: 0; }
  .performance .graph-switch button { font-size: 13px; min-height: 34px; padding: 7px 12px; }
  .perf-compare .graph-switch button { padding-inline: 9px; }
  .performance .graph-legend { width: 100%; margin: 9px 0 2px; gap: 20px; font-size: 13px; font-weight: 550; }
  .performance .graph-legend span::before { width: 11px; height: 11px; }
  .performance .perf-text-button { font-size: 13px; font-weight: 650; min-height: 38px; padding: 7px 11px; }
  .performance-chart .perf-text-button { width: 100%; }
  .perf-panel:has(.perf-summary, > button) .performance-chart { padding-bottom: 6px; border-bottom: 1px solid #e1e8e3; margin-bottom: 13px; }
  .performance .perf-summary { display: contents; }
  .perf-paragraph, .perf-summary [role=alert] { grid-column: 1 / -1; margin-bottom: 13px; }
  .perf-paragraph h3 { font-size: 15px; }
  .perf-summary p { font-size: 13px; line-height: 1.65; }
  .perf-summary button { justify-self: start; font-size: 13px; font-weight: 650; padding: 9px 17px; min-height: 38px; }
  .perf-panel > .perf-text-button { grid-column: 2; margin: 0; }
  .performance-sheet .record-note { font-size: 12px; margin-top: 13px; }
}

@media (min-width: 651px) and (max-width: 800px) {
  .performance { column-gap: 8px; }
  .perf-toolbar button { font-size: 13px; padding: 8px 11px; }
  .perf-panel { padding: 14px 15px; }
  .performance-sheet[data-view="comparison"]:has(.perf-compare) { grid-template-columns: minmax(0, 1fr) 275px; column-gap: 10px; }
  .performance-table table { font-size: 12px; }
  .performance-table th, .performance-table td { padding: 11px 5px; }
  .performance-table th:first-child { min-width: 80px; }
  .perf-compare .performance-chart { row-gap: 8px; }
}

@media (min-width: 651px) and (pointer: coarse) {
  .performance button:not(:disabled), .performance input[type=search], .performance select { min-height: 44px; }
  .perf-picks .perf-caret { top: 13px; }
  .perf-search input, .player-team-filter select { font-size: 16px; }
}

@media (max-width: 540px) {
  .performance { padding: 14px 12px 24px; }
  .performance-sheet { gap: 12px; }
  .perf-search { padding-left: 10px; gap: 7px; }
  .perf-search input:not(:focus) { font-size: clamp(14px, 4vw, 16px); }
  .perf-search .perf-caret { width: 34px; }
  .perf-picks { padding: 7px 32px 9px 9px; }
  .perf-picks .perf-caret { width: 32px; }
  .perf-chips { gap: 5px; }
  .perf-chips button { padding: 4px 7px; gap: 5px; font-size: 13px; }
  .perf-panel { padding: 9px; }
  .perf-switch button { min-height: 37px; font-size: clamp(12px, 3.75vw, 16px); padding: 6px 2px; }
  .record-heading { padding: 10px 6px 13px; }
  .record-heading h2 { padding: 0 9px; }
  .record-heading dt { max-width: 93px; font-size: clamp(12px, 3.6vw, 15px); }
  .record-heading dl:has(div:nth-child(4)) dt { font-size: 12px; }
  .performance-table table { font-size: 13px; }
  .performance-table th, .performance-table td { padding: 8px 6px; }
  .performance-table th:first-child { padding-left: 11px; }
  .performance .perf-text-button { font-size: 16px; }
  .record-note { font-size: 12px; }
}
`;
