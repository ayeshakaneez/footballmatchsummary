import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, useParams, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { fetchMatchSummary, fetchBatchMatchSummary, fetchLatestMatch, resolveVideoUrl } from '../services/api';
import { countGoalsAndFouls, eventsForTeam, getTeamNames, isEventVisible } from '../services/eventVisibility';
import MatchPossession from '../components/MatchPossession';
import Scoreboard from '../components/Scoreboard';
import PassDetails from '../components/PassDetails';
import WrittenSummary from '../components/WrittenSummary';
import MatchHighlights from '../components/MatchHighlights';

// Load Recharts only on pages that display graphs.
const MatchGraphs = lazy(() => import('../components/MatchGraphs'));

function MatchSummaryScreen() {
  // 1. Read the selected match. History sends a batch ID in the URL or a single ID in state.
  const routeBatchId = useParams().batchId;
  const location = useLocation();
  const liveResult = location.state?.result;
  const stateMatchId = location.state?.matchId;
  const matchId = stateMatchId || liveResult?.match_id;
  const navigate = useNavigate();
  const flags = useOutletContext();
  const highlightsSection = useRef(null);
  const [result, setResult] = useState(null);
  const [selectedEvent, setSelectedEvent] = useState(''); // Empty means All Events.
  const [selectedTeam, setSelectedTeam] = useState(''); // Empty means All Teams.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Load a saved match, a combined match or an upload that just finished.
  useEffect(() => {
    let active = true;

    async function loadSummary() {
      try {
        // Prefer saved results. During a new upload we may only have the live result.
        let data = liveResult;
        if (routeBatchId) {
          data = await fetchBatchMatchSummary(routeBatchId);
        } else if (matchId) {
          const savedMatch = await fetchMatchSummary(matchId);
          data = savedMatch || liveResult;
        } else if (!liveResult) {
          data = await fetchLatestMatch();
        }

        if (!active) return;
        setSelectedTeam('');
        setSelectedEvent('');
        setResult(data);
        setError(null);
      } catch (error) {
        if (!active) return;
        setError(error.message);
      }
      setLoading(false);
    }

    loadSummary();
    return () => {
      active = false;
    };
  }, [routeBatchId, matchId, liveResult]);

  function scrollToHighlights() {
    highlightsSection.current?.scrollIntoView?.({ block: 'start' });
  }

  useEffect(() => {
    const watch = new URLSearchParams(location.search).get('watch');
    if (result && watch === '1') scrollToHighlights();
  }, [result, location.search]);

  // Finish loading before reading teams, scores or events.
  if (loading) {
    return (
      <div style={styles.loadingPage}>
        <div style={styles.loadingContent}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2" style={styles.loadingIcon}>
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"></path>
          </svg>
          <p style={styles.loadingMessage}>Loading match data...</p>
        </div>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div style={styles.missingPage}>
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#bdbdbd" strokeWidth="2">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <p style={styles.missingTitle}>No Match Data Found</p>
        <p style={styles.missingReason}>
          {error || 'No match data available. Please upload and process a match first.'}
        </p>
        <button style={styles.uploadButton} onClick={() => navigate('/upload')}>Upload a Match</button>
        <button style={styles.homeButton} onClick={() => navigate('/home')}>Go Home</button>
      </div>
    );
  }

  // 2. Prepare the selected team's results.
  const matchData = result;
  const stadium = matchData.match?.location || matchData.location;
  const showStadium = (flags.stadium_input || flags.stadium_dropdown)
    && stadium && stadium !== 'Uploaded video' && stadium !== 'Uploaded videos';
  const savedMatchId = matchData.match?.matchId || matchData.match_id;
  const batchId = routeBatchId || matchData.batchId;
  // Use the same filter in one place at a time.
  const showChips = flags.summary_team_filter && flags.summary_team_chips;
  const eventFilter = flags.summary_event_filter ? selectedEvent : '';
  let team = '';
  if (flags.summary_team_filter) team = selectedTeam;

  let backLabel = 'Home';
  if (batchId) backLabel = 'Match history';

  let backPage = '/home';
  if (location.state?.fromFavorites) backPage = '/favorites';
  else if (batchId) backPage = '/predictions';

  function openHighlights() {
    if (batchId || team || eventFilter) {
      scrollToHighlights();
    } else {
      navigate('/highlights', { state: { matchId: savedMatchId || stateMatchId } });
    }
  }

  let players = matchData.players || [];
  if (team && matchData.score_sheet) {
    const selectedName = team.trim().toLowerCase();
    players = players.filter(player => player.team_name?.trim().toLowerCase() === selectedName);
  }

  const teamNames = getTeamNames(matchData, liveResult, location.state);
  const filterNames = ['', ...teamNames]; // An empty name means All Teams.
  const showGraphs = flags.match_team_graph || flags.match_player_graph ||
    flags.history_team_graph || flags.history_player_graph;

  // Count only this team's goals and fouls. The scoreboard always shows both teams.
  const allEvents = (matchData.events || []).filter(isEventVisible);
  const events = eventsForTeam(allEvents, team, eventFilter);
  const { goalCount, foulCount } = countGoalsAndFouls(events);
  let goals = goalCount + ' goals';
  let fouls = foulCount + ' fouls';
  if (goalCount === 1) goals = '1 goal';
  if (foulCount === 1) fouls = '1 foul';

  // Edit the sentence above the passes here.
  let summaryText = 'This match includes ' + goals + ' and ' + fouls + '.';
  if (team) summaryText = <><strong>{team}</strong> · {goals} · {fouls}</>;

  if (eventFilter) {
    const count = eventFilter === 'goal' ? goals : fouls;
    summaryText = <><strong>{team || 'All Teams'}</strong> · {count}</>;
  }

  // A paragraph needs a batch ID or a saved match ID that agrees with History.
  const sameMatch = !stateMatchId || String(savedMatchId) === String(stateMatchId);
  let showWrittenSummary = false;
  if (batchId || (savedMatchId && sameMatch)) showWrittenSummary = true;

  function renderScorer(player, index) {
    const teamName = player.team_name || 'Team unavailable';
    let shirt = 'Shirt number unavailable';
    if (player.jersey_number != null) shirt = '#' + player.jersey_number;
    let name = player.player_name || player.candidate_player_name || 'Name not in roster';
    if (player.unconfirmed) name += ' (unconfirmed)';

    return (
      <article key={index} style={styles.scorer}>
        {player.player_image && (
          <img src={resolveVideoUrl(player.player_image)} alt="Detected scorer"
            style={styles.scorerPhoto} />
        )}
        <p>{teamName} — {shirt} — {name}</p>
      </article>
    );
  }

  // Main layout of the match summary.
  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <button style={styles.headerButton} aria-label={backLabel} onClick={() => navigate(backPage)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M15 18l-6-6 6-6"></path>
          </svg>
        </button>
        <p style={styles.headerTitle}>AI Match Summary</p>
        <button style={styles.headerButton} aria-label="Open match highlights" onClick={openHighlights}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
        </button>
      </div>

      <div style={styles.scrollContent}>
        <Scoreboard match={matchData} teamNames={teamNames} team={team} onSelectTeam={setSelectedTeam} />

        {showStadium && <p style={styles.stadium}><strong>Stadium</strong> · {stadium}</p>}

        {/* Team filters, event totals, passes and the written summary. */}
        <div style={styles.aiInsight}>
          <div style={styles.insightCard}>
            <div style={styles.insightHeader}>
              <div style={styles.insightTitle}>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
                </svg>
                MATCH SUMMARY
              </div>
              {(flags.summary_event_filter || showChips) && (
                <div style={styles.filters}>
                  {flags.summary_event_filter && (
                    <select aria-label="Filter match results by event" style={styles.eventSelect}
                      value={eventFilter} onChange={event => setSelectedEvent(event.target.value)}>
                      <option value="">All Events</option>
                      <option value="goal">Goals</option>
                      <option value="foul">Fouls</option>
                    </select>
                  )}
                  {showChips && (
                    <div className="summary-team-chips" role="group" aria-label="Filter match results by team">
                      {filterNames.map((name, index) => (
                        <button key={index} type="button" aria-pressed={team === name} onClick={() => setSelectedTeam(name)}>
                          {name || 'All Teams'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <p style={styles.insightText} aria-live="polite">
              {summaryText}
            </p>
            {/* Keep the full paragraph in memory while viewing just goals or fouls. */}
            <div hidden={Boolean(eventFilter)}>
              <PassDetails match={matchData} teamNames={teamNames} team={team} />
              {showWrittenSummary && (
                <WrittenSummary match={matchData} batchId={batchId} team={team} />
              )}
            </div>
          </div>
        </div>

        {!eventFilter && (
          <MatchPossession key={batchId || savedMatchId} stats={matchData.possession}
            team={team} matchId={savedMatchId} batchId={batchId} />
        )}

        {/* Both Home and History open this same match summary. */}
        {showGraphs && (
          <Suspense fallback={<p role="status">Loading graphs…</p>}>
            <MatchGraphs key={batchId || savedMatchId} match={matchData} teamNames={teamNames}
              team={team} eventFilter={eventFilter} />
          </Suspense>
        )}

        {matchData.score_sheet && eventFilter !== 'foul' && <section style={styles.scorersSection}>
          <h2>Detected scorers</h2>
          {players.length === 0 && <p>No scorer identities were confirmed.</p>}
          {players.map(renderScorer)}
        </section>}

        <MatchHighlights match={matchData} teamNames={teamNames} team={team} eventFilter={eventFilter} sectionRef={highlightsSection} />

        <div style={styles.bottomSpace} />
      </div>

    </div>
  );
}

// 3. Styles
// #region Styles
const pageStyle = {
  backgroundColor: AppColors.backgroundLight,
  minHeight: '100vh',
  fontFamily: FontFamily,
  display: 'flex',
  flexDirection: 'column',
};

const styles = {
  stadium: { textAlign: 'center', margin: '10px 16px', overflowWrap: 'anywhere' },
  container: pageStyle,
  bottomSpace: { height: '20px' },
  scorersSection: { padding: 16 },
  scorer: { marginBottom: 20 },
  scorerPhoto: { width: 100, maxHeight: 140, objectFit: 'contain' },
  loadingPage: { ...pageStyle, alignItems: 'center', justifyContent: 'center' },
  loadingContent: { textAlign: 'center' },
  loadingIcon: { animation: 'spin 1s linear infinite' },
  loadingMessage: { fontFamily: FontFamily, color: '#9e9e9e', marginTop: '16px' },
  missingPage: {
    ...pageStyle,
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
  },
  missingTitle: {
    fontFamily: FontFamily,
    fontSize: '18px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginTop: '16px',
    textAlign: 'center',
  },
  missingReason: {
    fontFamily: FontFamily,
    fontSize: '13px',
    color: '#9e9e9e',
    marginTop: '8px',
    textAlign: 'center',
    maxWidth: '280px',
  },
  uploadButton: {
    marginTop: '24px',
    padding: '12px 32px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    border: 'none',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: '#fff',
    cursor: 'pointer',
  },
  homeButton: {
    marginTop: '12px',
    padding: '10px 32px',
    backgroundColor: 'transparent',
    borderRadius: '24px',
    border: `1px solid ${AppColors.primary}`,
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.primary,
    cursor: 'pointer',
  },
  scrollContent: {
    flex: 1,
    overflowY: 'auto',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px',
  },
  headerButton: {
    width: '40px',
    height: '40px',
    backgroundColor: AppColors.white,
    borderRadius: '50%',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
    cursor: 'pointer',
  },
  headerTitle: {
    fontFamily: FontFamily,
    fontSize: '18px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    margin: 0,
  },
  aiInsight: {
    padding: '8px 16px',
  },
  insightCard: {
    backgroundColor: `${AppColors.primary}0D`,
    borderRadius: '16px',
    padding: '20px',
    border: `1px solid ${AppColors.primary}33`,
  },
  filters: {
    display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, maxWidth: '100%',
  },
  eventSelect: {
    minHeight: 38, padding: '8px 14px', borderRadius: 24, cursor: 'pointer',
    border: '1px solid #b9d9c2', backgroundColor: 'white', color: AppColors.textPrimary,
    fontFamily: FontFamily, fontSize: 14, fontWeight: 600,
  },
  insightHeader: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: '8px',
    marginBottom: '12px',
  },
  insightTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    letterSpacing: '1px',
    color: AppColors.primary,
  },
  insightText: {
    fontFamily: FontFamily,
    fontSize: '15px',
    color: AppColors.textPrimary,
    lineHeight: 1.5,
  },
};
// #endregion

export default MatchSummaryScreen;
