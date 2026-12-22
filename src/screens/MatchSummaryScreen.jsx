import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation, useParams, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import {
  fetchMatchSummary, fetchBatchMatchSummary, fetchLatestMatch,
  fetchSavedWrittenSummary, fetchWrittenSummary, getEventVideos, resolveVideoUrl,
} from '../services/api';
import {
  countGoalsAndFouls, countPassesByTeam, getGoalAssister, getGoalBuildUp, getPassDetails,
  eventsForTeam, goalOrFoulDetails, isEventVisible, isPass, unassignedGoalNotice, visibleClips,
} from '../services/eventVisibility';
import { ClipScore, FouledPlayer } from '../components/MatchCard';

function MatchSummaryScreen() {
  // 1. Logic
  // History sends a batch ID in the URL or a single match ID in state.
  const { batchId } = useParams();
  const location = useLocation();
  const savedId = location.state?.matchId;
  const uploadId = location.state?.result?.match_id;
  const matchId = savedId || uploadId;

  // A new key clears the previous match's videos, score and written summary.
  let pageId = matchId || 'latest';
  if (batchId) pageId = 'batch-' + batchId;

  // 2. Screen (JSX)
  return <MatchSummaryPage key={pageId} routeBatchId={batchId} matchId={matchId} location={location} />;
}

function MatchSummaryPage({ routeBatchId, matchId, location }) {
  // 1. Logic
  const navigate = useNavigate();
  const flags = useOutletContext();
  const highlightsSection = useRef(null);
  const [matchData, setMatchData] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(''); // Empty means All Teams.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Read the saved match. A new upload can also send its live result.
  const liveResult = location.state?.result;

  useEffect(() => {
    let active = true;

    async function loadSummary() {
      try {
        let data;
        if (routeBatchId) {
          data = await fetchBatchMatchSummary(routeBatchId);
        } else if (matchId) {
          data = await fetchMatchSummary(matchId);
          if (!data) data = liveResult;
        } else if (liveResult) {
          data = liveResult;
        } else {
          data = await fetchLatestMatch();
        }

        if (!active) return;
        setMatchData(data);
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

  useEffect(() => {
    const watch = new URLSearchParams(location.search).get('watch');
    if (matchData && watch === '1') {
      highlightsSection.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [matchData, location.search]);

  // Only read match fields after the data has arrived.
  if (loading) return <LoadingMatch />;
  if (error || !matchData) return <MissingMatch error={error} />;

  const savedMatchId = matchData.match?.matchId || matchData.match_id;
  const stateMatchId = location.state?.matchId;
  const batchId = routeBatchId || matchData.batchId;
  // Use the same filter in one place at a time.
  const showChips = flags.summary_team_filter && flags.summary_team_chips;
  const showScoreboardButtons = flags.summary_team_filter && !flags.summary_team_chips;
  const team = flags.summary_team_filter ? selectedTeam : '';

  function goBack() {
    if (location.state?.fromFavorites) {
      navigate('/favorites');
    } else if (batchId) {
      navigate('/predictions');
    } else {
      navigate('/home');
    }
  }

  function openHighlights() {
    if (batchId || team) {
      highlightsSection.current?.scrollIntoView?.({ block: 'start' });
    } else {
      navigate('/highlights', { state: { matchId: savedMatchId || stateMatchId } });
    }
  }

  // The scoreboard uses index 0 for the left team and 1 for the right.
  const matchDate = matchData.match?.matchDate;
  const dateLabel = matchDate ? new Date(matchDate).toLocaleDateString() : 'Today';
  let players = matchData.players || [];
  if (team && matchData.score_sheet) {
    const selectedName = team.trim().toLowerCase();
    players = players.filter(player => player.team_name?.trim().toLowerCase() === selectedName);
  }

  function getTeamName(index) {
    const savedTeam = matchData.teams?.[index];
    const storedName = savedTeam?.teamName || savedTeam?.T_name;
    if (storedName) return storedName;

    const detectedName = liveResult?.score_sheet?.[index]?.team_name;
    if (detectedName) return detectedName;

    if (index === 0) return liveResult?.team_a_name || location.state?.team1Name || 'Home';
    return liveResult?.team_b_name || location.state?.team2Name || 'Away';
  }

  const teamNames = [getTeamName(0), getTeamName(1)];

  function getScore(index) {
    // The live result has scores in team order. Saved matches use team IDs.
    if (matchData.score_sheet) return matchData.score_sheet[index]?.score ?? 0;

    const teamId = matchData.teams?.[index]?.teamId;
    const teamPlay = matchData.play?.find(play => play.teamId === teamId);
    return teamPlay?.score ?? 0;
  }

  // Filter once. The score and the original event history stay intact.
  const allEvents = (matchData.events || []).filter(isEventVisible);
  let events = eventsForTeam(allEvents, team);
  let passTotals = [];
  if (flags.show_pass_count) {
    passTotals = countPassesByTeam(allEvents, teamNames, flags.show_pass_details);
    if (team) passTotals = passTotals.filter(row => row.team === team);
  }

  // Grouped passes already appear above the highlights. Never list them twice.
  if (flags.show_pass_count || flags.show_pass_details === false) {
    events = events.filter(event => !isPass(event));
  }

  const { goalCount, foulCount } = countGoalsAndFouls(events);
  const goals = goalCount === 1 ? '1 goal' : goalCount + ' goals';
  const fouls = foulCount === 1 ? '1 foul' : foulCount + ' fouls';

  // Full-match reels include both teams. For one team play only its clips, in order.
  let reelUrl = matchData.reel?.url || matchData.reelUrl;
  const showEventReels = matchData.separateGoalFoulReels ?? matchData.features?.separate_goal_foul_reels;

  // Each event belongs under its video or in the list of events without a clip.
  let clips = visibleClips({ clips: matchData.clips, events }, resolveVideoUrl);
  if (team) {
    reelUrl = null;
    clips = clips.filter(clip => clip.events.length > 0);
  }

  const teamVideos = [];
  const captionedEvents = new Set();
  for (const clip of clips) {
    if (team) teamVideos.push(resolveVideoUrl(clip.url));
    for (const event of clip.events) {
      captionedEvents.add(event);
    }
  }
  const eventsWithoutClip = events.filter(event => !captionedEvents.has(event));

  function videosForType(type) {
    if (!team) return getEventVideos(events, type);

    // A shared clip can contain multiple goals. Add its URL only once.
    const videos = [];
    for (const clip of clips) {
      const matchesType = clip.events.some(event => (event.eventType || event.event) === type);
      if (matchesType) videos.push(resolveVideoUrl(clip.url));
    }

    // A single clip already has its own player and caption below.
    if (videos.length < 2) return [];
    return videos;
  }

  // 2. Screen (JSX)
  // These small pieces are used in the page below.
  function renderScorer(player, index) {
    const teamName = player.team_name || 'Team unavailable';
    const shirt = player.jersey_number == null ? 'Shirt number unavailable' : '#' + player.jersey_number;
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

  function renderScoreboardTeam(index) {
    const name = teamNames[index];
    let highlighted = index === 0;
    if (showScoreboardButtons && team) highlighted = team === name;
    const logoStyle = { ...styles.teamLogo, opacity: highlighted ? 1 : 0.6 };
    const badge = (
      <>
        <span style={logoStyle}>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none"
            stroke={highlighted ? AppColors.primary : '#9e9e9e'} strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
        </span>
        <span style={styles.teamName}>{name}</span>
      </>
    );
    if (!showScoreboardButtons) return <div style={styles.teamColumn}>{badge}</div>;
    return (
      <button type="button" className="summary-team" style={styles.teamColumn}
        title={'Show results for ' + name} aria-pressed={team === name} onClick={() => setSelectedTeam(name)}>
        {badge}
      </button>
    );
  }

  // The empty name resets the filter to All Teams.
  function teamChip(name) {
    return (
      <button type="button" aria-pressed={team === name} onClick={() => setSelectedTeam(name)}>
        {name || 'All Teams'}
      </button>
    );
  }

  function renderPassTeam(row) {
    const teamStyle = flags.show_pass_details ? styles.passCard : styles.passTeam;
    return (
      <div key={row.team} style={teamStyle}>
        <dt>{row.team}</dt>
        <dd style={styles.passNumber}>{row.count}</dd>
        {row.passes && (
          <dd style={styles.passRows}>
            <PassList passes={row.passes} match={matchData} label={'Passes by ' + row.team} />
          </dd>
        )}
      </div>
    );
  }

  // Changing teams clears the previous paragraph and cancels any pending request.
  function renderWrittenSummary() {
    if (!batchId) {
      if (!savedMatchId) return null;
      if (stateMatchId && String(savedMatchId) !== String(stateMatchId)) return null;
    }
    const saveEnabled = flags.save_written_summary === true;
    const summaryKey = (batchId || savedMatchId) + '-' + team + '-' + saveEnabled;
    return <WrittenMatchSummary key={summaryKey} saveEnabled={saveEnabled}
      batchId={batchId} matchId={savedMatchId} team={team} />;
  }

  function renderEvent(event, index) {
    const id = event.eventId ?? event.E_id ?? index;
    if (isPass(event) && flags.show_pass_details) {
      return (
        <div className="highlight-event" key={id}>
          <strong>Pass · {event.teamName || event.team_name || 'Team unconfirmed'}</strong>
          <PassPlayers event={event} match={matchData} />
        </div>
      );
    }
    let assister = null;
    if (flags.show_assister_on_goal) {
      assister = getGoalAssister(event, matchData);
    }
    const passes = flags.show_goal_build_up ? getGoalBuildUp(event, matchData) : [];
    return (
      <HighlightEvent key={id} event={event} match={matchData} assister={assister} passes={passes} />
    );
  }

  function renderClip(clip, index) {
    const title = 'Highlight ' + (index + 1);
    return (
      <figure key={clip.url} className="summary-highlight-card">
        <video aria-label={title} controls playsInline preload="metadata" src={resolveVideoUrl(clip.url)} />
        <figcaption>
          <strong>{title}</strong>
          {clip.events.map(renderEvent)}
          {clip.events.length === 0 && <p className="highlight-event">{clip.event_types.join(' · ')}</p>}
        </figcaption>
      </figure>
    );
  }

  // Main layout of the match summary.
  return (
    <div style={styles.container}>
      <style>{summaryCss}</style>
      {/* Header */}
      <div style={styles.header}>
        <button style={styles.headerButton} aria-label={batchId ? 'Match history' : 'Home'} onClick={goBack}>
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
        {/* Scoreboard */}
        <div style={styles.scoreboard}>
          <div style={styles.scoreboardCard}>
            <div style={styles.cardHeader}>
              <div style={styles.leagueBadge}>
                <span style={styles.leagueText}>Goals in the uploaded footage</span>
              </div>
              <span style={styles.statusTextSmall}>{dateLabel}</span>
            </div>
            <div style={styles.teamsRow} role="group" aria-label="Match scoreboard">
              {renderScoreboardTeam(0)}
              <div style={styles.teamColumn}>
                <div style={styles.scoreDisplay}>
                  <ClipScore notice={unassignedGoalNotice(matchData)}>
                    <span style={styles.scoreNumber}>{getScore(0)}</span>
                    <span style={styles.scoreDash}>-</span>
                    <span style={styles.scoreNumber}>{getScore(1)}</span>
                  </ClipScore>
                </div>
                {showScoreboardButtons && (
                  <button type="button" className="summary-all-teams" aria-pressed={!team}
                    onClick={() => setSelectedTeam('')}>All Teams</button>
                )}
              </div>
              {renderScoreboardTeam(1)}
            </div>
          </div>
        </div>

        {/* AI Insight */}
        <div style={styles.aiInsight}>
          <div style={styles.insightCard}>
            <div style={styles.insightHeader}>
              <div style={styles.insightTitle}>
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
                </svg>
                MATCH SUMMARY
              </div>
              {showChips && (
                <div className="summary-team-chips" role="group" aria-label="Filter match results by team">
                  {teamChip('')}
                  {teamChip(teamNames[0])}
                  {teamChip(teamNames[1])}
                </div>
              )}
            </div>
            <p style={styles.insightText} aria-live="polite">
              {team ? <><strong>{team}</strong> · {goals} · {fouls}</> : `This match includes ${goals} and ${fouls}.`}
            </p>
            {flags.show_pass_count && (
              <section style={styles.passSection}>
                <h3 style={styles.passTitle}>Passes by team</h3>
                {passTotals.length === 0 && <p style={styles.insightText}>No passes recorded.</p>}
                <dl style={styles.passList}>{passTotals.map(renderPassTeam)}</dl>
              </section>
            )}
            {renderWrittenSummary()}
          </div>
        </div>

        {matchData.score_sheet && <section style={styles.scorersSection}>
          <h2>Detected scorers</h2>
          {players.length === 0 && <p>No scorer identities were confirmed.</p>}
          {players.map(renderScorer)}
        </section>}
        <section className="summary-highlights" ref={highlightsSection}>
          <h2>{team || 'Match'} highlights</h2>
          {!reelUrl && clips.length === 0 && <p>No highlights are available for {team || 'this match'}.</p>}
          <div className="summary-highlight-grid" key={team}>
            {reelUrl && <figure className="summary-highlight-card match-reel">
              <video aria-label="Match highlight reel" controls playsInline preload="metadata" src={resolveVideoUrl(reelUrl)} />
              <figcaption>Match highlight reel</figcaption>
            </figure>}
            {team && teamVideos.length > 1 && (
              <EventReel videos={teamVideos} title={team + ' highlight reel'} main />
            )}
            {showEventReels && <>
              <EventReel videos={videosForType('goal')} title="Goal highlights" />
              <EventReel videos={videosForType('foul')} title="Foul highlights" />
            </>}
            {clips.map(renderClip)}
          </div>
          {eventsWithoutClip.length > 0 && <section className="events-without-clips">
            <h3>Events without a highlight</h3>
            {eventsWithoutClip.map(renderEvent)}
          </section>}
        </section>

        <div style={styles.bottomSpace} />
      </div>

    </div>
  );
}

function LoadingMatch() {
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

function MissingMatch({ error }) {
  const navigate = useNavigate();

  return (
    <div style={styles.missingPage}>
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#bdbdbd" strokeWidth="2">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <p style={styles.missingTitle}>
        No Match Data Found
      </p>
      <p style={styles.missingReason}>
        {error || 'No match data available. Please upload and process a match first.'}
      </p>
      <button
        style={styles.uploadButton}
        onClick={() => navigate('/upload')}
      >
        Upload a Match
      </button>
      <button
        style={styles.homeButton}
        onClick={() => navigate('/home')}
      >
        Go Home
      </button>
    </div>
  );
}

function WrittenMatchSummary({ matchId, batchId, team, saveEnabled }) {
  // 1. Logic
  // null means we still need to check the database. An empty string means no paragraph yet.
  const [summary, setSummary] = useState(saveEnabled ? null : '');
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const activeRequest = useRef(null);

  // Opening a match or choosing a team reads its paragraph without running Gemma.
  const loadSaved = summary === null && !error;
  useEffect(() => {
    if (!loadSaved) return;
    const request = new AbortController();

    async function loadSummary() {
      try {
        const result = await fetchSavedWrittenSummary(matchId, batchId, request.signal, team);
        if (!request.signal.aborted) setSummary(result.summary || '');
      } catch (err) {
        if (!request.signal.aborted) setError(err.message || 'Could not load the saved summary.');
      }
    }

    loadSummary();
    return () => request.abort();
  }, [loadSaved, matchId, batchId, team]);

  useEffect(() => {
    return () => activeRequest.current?.abort();
  }, []);

  // Keep the last paragraph visible until the new one is ready.
  async function generateSummary() {
    if (activeRequest.current) return;

    const request = new AbortController();
    activeRequest.current = request;
    setGenerating(true);
    setError('');

    try {
      const result = await fetchWrittenSummary(matchId, batchId, request.signal, team);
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

  const showButton = summary !== null && (saveEnabled || !summary);
  let buttonText = 'Generate written summary';
  if (error) buttonText = 'Retry written summary';
  if (summary) buttonText = 'Regenerate Summary';

  // 2. Screen (JSX)
  return (
    <div className="written-match-summary">
      <div role="status" aria-live="polite">
        {loadSaved && <p>Loading saved summary…</p>}
        {summary && <p>{summary}</p>}
        {generating && <p>Writing your match summary…</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {summary === null && error && <button type="button" onClick={() => setError('')}>
        Retry loading summary
      </button>}
      {showButton && <button type="button" disabled={generating} onClick={generateSummary}>
        {buttonText}
      </button>}
    </div>
  );
}

// One reel URL plays as one video. Older matches may have one URL per goal or foul.
function EventReel({ videos, title, main = false }) {
  // 1. Logic
  const [videoIndex, setVideoIndex] = useState(0);
  if (videos.length === 0) return null;

  const currentVideo = videos[videoIndex];

  // When the last video ends, return to the first and wait for Play.
  function playNext() {
    const nextIndex = videoIndex + 1;
    if (nextIndex < videos.length) setVideoIndex(nextIndex);
    else setVideoIndex(0);
  }

  // 2. Screen (JSX)
  return (
    <figure className={main ? 'summary-highlight-card match-reel' : 'summary-highlight-card'}>
      <video
        key={currentVideo}
        src={currentVideo}
        aria-label={title}
        controls playsInline preload="metadata"
        autoPlay={videoIndex > 0}
        onEnded={playNext}
      />
      <figcaption>{title}</figcaption>
    </figure>
  );
}

// The team totals and the build-up to a goal both use the same list.
function PassList({ passes, match, label }) {
  return (
    <ol aria-label={label} style={styles.passEvents}>
      {passes.map((event, index) => (
        <li key={event.eventId ?? index}>
          <PassPlayers event={event} match={match} />
        </li>
      ))}
    </ol>
  );
}

// The left player made the pass. The right player received it.
function PassPlayers({ event, match }) {
  const { passer, receiver } = getPassDetails(event, match);

  return (
    <div style={styles.passPair}>
      <span>{passer}</span>
      <span style={styles.passArrow} aria-label="passed to">→</span>
      <span>{receiver}</span>
    </div>
  );
}

// Edit here to change the caption under each highlight.
function HighlightEvent({ event, match, assister, passes }) {
  // 1. Logic
  const details = goalOrFoulDetails(event, match.occurBy);
  let type, player, team, description;

  if (details) {
    type = details.label;
    player = details.player;
    team = details.team;
  } else {
    // Other event types use the names and description sent by the API.
    const eventType = event.eventType || event.Event_type || event.event || event.type || 'Event';
    type = eventType.replace(/_/g, ' ');
    player = event.playerName || event.detected_player_name || event.detectedPlayerName || event.player;
    team = event.teamName || event.team_name || event.detected_team_name;
    description = event.description || event.Description || event.eventName || event.Event_name;
  }

  // 2. Screen (JSX)
  return (
    <div className="highlight-event">
      <p><strong className="highlight-event-type" data-type={type.toLowerCase()}>{type}</strong>
        {player && <> · {player}</>}{team && <> · {team}</>}
      </p>
      {assister && (
        <p className="highlight-event-description">Assisted by <strong>{assister}</strong></p>
      )}
      {passes.length > 0 && (
        <section style={styles.goalBuildUp}>
          <strong style={styles.buildUpTitle}>Goal build-up</strong>
          <PassList passes={passes} match={match} label="Passes leading to this goal" />
        </section>
      )}
      {description && <p className="highlight-event-description">{description}</p>}
      <FouledPlayer player={details?.fouledPlayer} />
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

const scoreStyle = {
  fontFamily: FontFamily,
  fontSize: '36px',
  fontWeight: '800',
};

const styles = {
  container: pageStyle,
  bottomSpace: { height: '20px' },
  scorersSection: { padding: 16 },
  scorer: { marginBottom: 20 },
  scorerPhoto: { width: 100, maxHeight: 140, objectFit: 'contain' },
  passEvents: { listStyle: 'none' },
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
  scoreboard: {
    padding: '16px 16px 8px',
  },
  scoreboardCard: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid #e0e0e0',
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '16px',
  },
  leagueBadge: {
    padding: '6px 12px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '20px',
  },
  leagueText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '600',
    color: AppColors.primary,
  },
  statusTextSmall: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#757575',
  },
  teamsRow: {
    display: 'flex',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  teamColumn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  teamLogo: {
    width: '64px',
    height: '64px',
    backgroundColor: '#f5f5f5',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamName: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    marginTop: '8px',
  },
  scoreDisplay: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  scoreNumber: scoreStyle,
  scoreDash: { ...scoreStyle, color: `${AppColors.primary}80` },
  aiInsight: {
    padding: '8px 16px',
  },
  insightCard: {
    backgroundColor: `${AppColors.primary}0D`,
    borderRadius: '16px',
    padding: '20px',
    border: `1px solid ${AppColors.primary}33`,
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
  passSection: {
    marginTop: 16,
    color: AppColors.textPrimary,
  },
  passTitle: {
    fontSize: 15,
    margin: '0 0 8px',
  },
  passList: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 10,
    margin: 0,
  },
  passTeam: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: '1 1 150px',
    maxWidth: 300,
    gap: 12,
    padding: '10px 14px',
    fontSize: 14,
    overflowWrap: 'anywhere',
    backgroundColor: AppColors.white,
    border: '1px solid #dce9df',
    borderRadius: 12,
  },
  passCard: {
    display: 'grid',
    gridTemplateColumns: '1fr auto',
    alignContent: 'start',
    alignItems: 'center',
    flex: '1 1 330px',
    minWidth: 0,
    padding: '12px 16px',
    backgroundColor: AppColors.white,
    border: '1px solid #dce9df',
    borderRadius: 12,
    fontSize: 15,
    fontWeight: 600,
    overflowWrap: 'anywhere',
  },
  passRows: {
    gridColumn: '1 / -1',
    maxHeight: 260,
    overflowY: 'auto',
    margin: '8px 0 0',
  },
  goalBuildUp: {
    marginTop: 12,
    padding: '10px 14px 2px',
    backgroundColor: '#f6faf7',
    border: '1px solid #dce9df',
    borderRadius: 10,
  },
  buildUpTitle: {
    display: 'block',
    marginBottom: 6,
    fontSize: 14,
    color: '#145f32',
  },
  passPair: {
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    gap: 10,
    borderTop: '1px solid #e6eee8',
    padding: '9px 0',
    fontSize: 14,
    fontWeight: 400,
    lineHeight: 1.45,
    overflowWrap: 'anywhere',
  },
  passArrow: {
    color: '#087436',
    fontWeight: 700,
    fontSize: 18,
  },
  passNumber: {
    fontSize: 18,
    fontWeight: 700,
    margin: 0,
    color: '#087436',
  },
  insightText: {
    fontFamily: FontFamily,
    fontSize: '15px',
    color: AppColors.textPrimary,
    lineHeight: 1.5,
  },
};

// CSS for team buttons, videos and the written summary.
const summaryCss = `
.summary-team, .summary-all-teams {
  color: var(--text-primary);
  border: 1px solid #c9dfcf;
  border-radius: 16px;
  background: white;
  padding: 10px 20px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.summary-all-teams {
  margin-top: 8px;
  border-radius: 24px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.summary-team:hover, .summary-all-teams:hover { border-color: #22aa4d; background: #f2fcf4; }
.summary-team[aria-pressed="true"] { background: #edfff1; border-color: #19a646; color: #11632b; }
.summary-all-teams[aria-pressed="true"] { background: var(--primary); border-color: var(--primary); }
.summary-team:focus-visible, .summary-all-teams:focus-visible { outline: 2px solid #11632b; outline-offset: 3px; }
@media (max-width: 480px) {
  .summary-team { padding: 8px 2px; width: 32%; }
  .summary-all-teams { padding: 8px 7px; font-size: 12px; }
}
.summary-highlights { padding: 24px 16px; width: 100%; max-width: 1328px; margin: 0 auto; }
.summary-highlights h2 { font-size: 18px; font-weight: 700; margin-bottom: 18px; }
.summary-highlight-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 640px)); justify-content: center; gap: 24px; }
.summary-highlight-card { margin: 0; min-width: 0; background: white; border: 1px solid #e0e8e1; border-radius: 14px; overflow: hidden; }
.summary-highlight-card.match-reel { grid-column: 1 / -1; width: 100%; max-width: 840px; justify-self: center; }
.summary-highlight-card video { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: contain; background: #102213; }
.summary-highlight-card figcaption { font-size: 14px; font-weight: 600; padding: 14px 18px; }
.highlight-event { margin-top: 6px; font-size: 14px; font-weight: 400; line-height: 1.5; overflow-wrap: anywhere; }
.highlight-event-type { color: #44564b; text-transform: capitalize; }
.highlight-event-type[data-type="goal"] { color: #167532; }
.highlight-event-description { color: #526056; }
.events-without-clips { margin-top: 24px; }

.written-match-summary p { margin-top: 12px; line-height: 1.6; }
.written-match-summary [role="alert"] { color: #96281d; }
.written-match-summary button { margin-top: 14px; padding: 10px 16px; border-radius: 10px; background: var(--primary); color: var(--text-primary); font-weight: 600; }
.written-match-summary button:disabled { opacity: .6; cursor: wait; }
`;
// #endregion

export default MatchSummaryScreen;
