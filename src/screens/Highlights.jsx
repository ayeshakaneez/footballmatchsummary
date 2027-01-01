import HighlightVideo from '../components/HighlightVideo';
import { FouledPlayer } from '../components/MatchEvents';
import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { fetchHighlights, fetchHomeHighlights, resolveVideoUrl } from '../services/api';
import { isEventVisible } from '../services/eventVisibility';

// The list shows the time next to the title. The detail screen puts it after the team.
function playerLine(highlight, includeTime = false) {
  const parts = [];
  if (highlight.player) parts.push(highlight.player);
  if (highlight.team) parts.push(highlight.team);
  if (includeTime && highlight.time) parts.push(highlight.time);
  return parts.join(' · ');
}

// Home opens /highlights without an ID. A match still opens its own clips.
function MatchHighlightsList() {
  const { state, search } = useLocation();
  const flags = useOutletContext();
  const matchId = state?.matchId;
  // Older links pass the batch ID in the URL, for example /highlights?batch=abc123.
  const batchId = state?.batchId || new URLSearchParams(search).get('batch');

  // Changing the key starts a fresh list when the user opens another match.
  if (matchId || batchId) {
    let key = 'match-' + matchId;
    if (batchId) key = 'batch-' + batchId;
    return <SavedHighlights key={key} matchId={matchId} batchId={batchId} />;
  }

  // Edit the Home filters here. Saved matches work with both switches off.
  const chips = [];
  if (flags.all_match_highlights) chips.push('All', 'Goals', 'Fouls');
  if (flags.master_highlights) chips.push('Master Highlights');
  if (chips.length === 0) {
    let message = 'Highlights are turned off.';
    if (flags.loadFailed) message = 'Could not load highlight settings.';
    return (
      <div style={listStyles.emptyState}>
        <p role="status">{message}</p>
        <Link to="/home">Back to Home</Link>
      </div>
    );
  }
  return <HomeHighlights chips={chips} />;
}

function HomeHighlights({ chips }) {
  const [groups, setGroups] = useState(null);
  const [selected, setSelected] = useState(chips[0]);
  const [error, setError] = useState(false);
  const [failedVideos, setFailedVideos] = useState([]);

  // Home loads all the groups once. Clicking a chip needs no new request.
  useEffect(() => {
    let active = true;

    async function loadVideos() {
      try {
        const videos = await fetchHomeHighlights();
        if (active) setGroups(videos);
      } catch {
        if (active) setError(true);
      }
    }

    loadVideos();
    return () => { active = false; };
  }, []);

  const videos = groups?.[selected] || [];
  let videoCount = videos.length + ' videos';
  if (videos.length === 1) videoCount = '1 video';
  if (videos.length === 0) videoCount = 'No videos available for this filter.';

  function chooseFilter(chip) {
    setSelected(chip);
    // Keep an error only while its video stays on screen.
    if (!groups) return;
    const nextVideos = groups[chip];
    setFailedVideos(previous => previous.filter(video => nextVideos.includes(video)));
  }

  // Home shows the two team names above each video.
  function renderVideo(video) {
    const { match, details, videoPath } = video;
    // A goal and a foul can share the same video. Give each event its own key.
    const videoKey = videoPath + '-' + (video.event?.eventId ?? 'reel');
    const first = match.teams?.[0]?.teamName || 'Team A';
    const second = match.teams?.[1]?.teamName || 'Team B';
    const title = first + ' vs ' + second;
    let label = 'Master Highlights';
    if (details) label = details.label;
    const failed = failedVideos.includes(video);

    return (
      <article key={videoKey} className="history-event">
        <header>
          <strong>{title}</strong>
          {match.matchDate && <span>{new Date(match.matchDate).toLocaleDateString()}</span>}
        </header>
        <p><strong>{label}</strong>{details && <> · {details.player} · {details.team}</>}</p>
        <FouledPlayer player={details?.fouledPlayer} />
        {failed && <p>Video unavailable.</p>}
        {!failed && (
          <HighlightVideo controls playsInline preload="metadata" src={videoPath} aria-label={title + ' ' + label}
            onError={() => setFailedVideos(previous => [...previous, video])} />
        )}
      </article>
    );
  }

  // Home shows one button for each enabled filter.
  return (
    <main className="home-highlights">
      <style>{highlightsCss}</style>
      <header>
        <Link to="/home" aria-label="Back to Home" style={listStyles.headerButton}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </Link>
        <h1 style={listStyles.headerTitle}>Highlights</h1>
      </header>
      <div className="summary-team-chips video-chips" role="group" aria-label="Filter highlights">
        {chips.map(chip => (
          <button key={chip} type="button" aria-pressed={selected === chip} onClick={() => chooseFilter(chip)}>
            {chip}
          </button>
        ))}
      </div>

      {error && <p role="alert">Could not load highlights. <button onClick={() => window.location.reload()}>Try again</button></p>}
      {!error && !groups && <p role="status">Loading highlights…</p>}
      {groups && <p role="status">{videoCount}</p>}
      <div className="history-event-list">
        {videos.map(renderVideo)}
      </div>
    </main>
  );
}

// Match History sends a match ID for one upload or a batch ID for several clips.
function SavedHighlights({ matchId, batchId }) {
  const navigate = useNavigate();
  const [highlights, setHighlights] = useState(null);
  const loading = highlights === null;

  useEffect(() => {
    let active = true;

    async function loadHighlights() {
      try {
        const items = await fetchHighlights(matchId, batchId);
        const visibleHighlights = [];
        for (const item of items) {
          if (!isEventVisible(item)) continue;
          const type = item.type.charAt(0).toUpperCase() + item.type.slice(1);
          visibleHighlights.push({ ...item, type });
        }
        if (active) setHighlights(visibleHighlights);
//         const goals = [];
// const fouls = [];
// const others = [];

// for (const video of visibleHighlights) {

//   if (video.type === 'Goal') {
//     goals.push(video);
//   }
//   else if (video.type === 'Foul') {
//     fouls.push(video);
//   }
//   else {
//     others.push(video);
//   }
// }

// const orderedVideos = goals.concat(fouls, others);

// if (active) {
//   setHighlights(orderedVideos);
// }
      } catch (error) {
        console.error('Error loading highlights:', error);
        if (active) setHighlights([]);
      }
    }

    loadHighlights();
    return () => { active = false; };
  }, [matchId, batchId]);

  // Click a match clip to open its detail page.
  function renderHighlight(highlight) {
    const eventName = highlight.type || 'Event';
    let time = '';
    if (highlight.time && highlight.time !== '—') time = '– ' + highlight.time;

    const showPlayer = highlight.player && highlight.player !== highlight.type;

    return (
      <div
        key={highlight.id}
        style={listStyles.highlightCard}
        onClick={() => navigate('/expanded', { state: { highlight } })}
      >
        <div style={listStyles.cardHeaderRow}>
          <div style={listStyles.cardTitle}>
            <p style={listStyles.cardEvent}>{eventName} {time}</p>
            {showPlayer && <p style={listStyles.cardPlayer}>{playerLine(highlight)}</p>}
            <FouledPlayer player={highlight.fouledPlayer} />
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#bdbdbd" strokeWidth="2">
            <path d="M9 18l6-6-6-6"></path>
          </svg>
        </div>

        {/* Video Clip Preview */}
        {highlight.videoPath && (
          <div style={listStyles.videoContainer} onClick={(e) => e.stopPropagation()}>
            <HighlightVideo
              src={highlight.videoPath}
              controls
              preload="metadata"
              playsInline
              style={listStyles.videoPlayer}
            >
              Your browser does not support video playback.
            </HighlightVideo>
          </div>
        )}

        {highlight.description && (
          <div style={listStyles.aiSummary}>
            <div style={listStyles.aiHeader}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
              </svg>
              <span style={listStyles.aiLabel}>AI SUMMARY</span>
            </div>
            <p style={listStyles.aiText}>{highlight.description}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div key="match" style={listStyles.container}>
      <div style={listStyles.header}>
        <button style={listStyles.headerButton} onClick={() => navigate('/upload')}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
        </button>
        <h1 style={listStyles.headerTitle}>Match Highlights</h1>
        <button style={listStyles.headerButton} onClick={() => navigate('/home')}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
          </svg>
        </button>
      </div>

      {/* Summary header */}
      <div style={listStyles.matchSummary}>
        <div style={listStyles.summaryBadge}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
          </svg>
          <span style={listStyles.summaryLabel}>
            AI-POWERED • {highlights?.length || 0} EVENTS DETECTED
          </span>
        </div>
      </div>

      {/* Highlights list */}
      <div style={listStyles.highlightsList}>
        {loading && (
          <div style={listStyles.emptyState}>
            <p style={listStyles.loadingText}>Loading highlights from database...</p>
          </div>
        )}
        {!loading && highlights.length === 0 && (
          <div style={listStyles.emptyState}>
            <p style={listStyles.emptyTitle}>No highlights found</p>
            <p style={listStyles.emptyText}>Upload and analyze a match to see highlights here</p>
            <button style={listStyles.uploadCTA} onClick={() => navigate('/upload')}>
              Upload Video
            </button>
          </div>
        )}
        {!loading && highlights.map(renderHighlight)}
      </div>
    </div>
  );
}

function ExpandedHighlightView() {
  // 1. Logic for the selected highlight
  const navigate = useNavigate();
  const { state } = useLocation();
  const highlight = state?.highlight;

  // An old browser-history entry must not reopen a now-hidden event.
  if (!highlight || !isEventVisible(highlight)) {
    return (
      <div style={detailStyles.container}>
        <p>This event is hidden from highlights.</p>
        <button onClick={() => navigate('/highlights')}>Back to highlights</button>
      </div>
    );
  }

  const rawPath = highlight.videoPath || highlight.VideoPath || highlight.annotated_video || highlight.video_path;
  const videoUrl = resolveVideoUrl(rawPath);
  const hasVideo = Boolean(videoUrl);
  const showNotice = Boolean(highlight.scoreNotice);
  const playerDetails = playerLine(highlight, true);
  const homeCode = highlight.teamHome?.substring(0, 3).toUpperCase() || 'RMA';
  const awayCode = highlight.teamAway?.substring(0, 3).toUpperCase() || 'BAR';

  // 2. Screen (JSX) for one highlight
  return (
    <div style={detailStyles.container}>
      <div style={detailStyles.topBar}>
        <button style={detailStyles.topButton} onClick={() => navigate(-1)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M18 15l-6-6-6 6"></path>
          </svg>
        </button>
        <div style={detailStyles.topCenter}>
          <p style={detailStyles.topTitle}>MATCH HIGHLIGHTS</p>
          <p style={detailStyles.topSubtitle}>Premier League • Week 24</p>
        </div>
        <button style={detailStyles.topButton}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
            <polyline points="16 6 12 2 8 6"></polyline>
            <line x1="12" y1="2" x2="12" y2="15"></line>
          </svg>
        </button>
      </div>

      <div style={detailStyles.videoPlayer}>
        <div style={detailStyles.videoContainer}>
          {hasVideo && (
            <HighlightVideo
              key={videoUrl}
              src={videoUrl}
              controls
              autoPlay={false}
              preload="metadata"
              playsInline
              style={detailStyles.clipVideo}
            >
              Your browser does not support video playback.
            </HighlightVideo>
          )}
          {!hasVideo && (
            <div style={detailStyles.noVideoFallback}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
              </svg>
              <p style={detailStyles.noVideoText}>No clip available for this event</p>
            </div>
          )}
        </div>
      </div>

      <div style={detailStyles.eventDetails}>
        <div style={detailStyles.eventHeader}>
          <div style={detailStyles.eventInfo}>
            <div style={detailStyles.aiBadge}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
              </svg>
              <span>AI Insight</span>
            </div>
            <p style={detailStyles.eventTitle}>{highlight.title || 'Highlight'}</p>
            <p style={detailStyles.eventMeta}>{playerDetails}</p>
            <FouledPlayer player={highlight.fouledPlayer} />
          </div>
          <div style={detailStyles.scoreBoxes}>
            {showNotice && (
              <span style={detailStyles.scoreNotice}>{highlight.scoreNotice}</span>
            )}
            {!showNotice && (
              <>
                <div style={detailStyles.scoreBox}>
                  <span style={detailStyles.scoreTeam}>{homeCode}</span>
                  <span style={detailStyles.scoreValue}>{highlight.scoreHome ?? '—'}</span>
                </div>
                <div style={detailStyles.scoreDivider}></div>
                <div style={detailStyles.scoreBox}>
                  <span style={detailStyles.scoreTeam}>{awayCode}</span>
                  <span style={detailStyles.scoreValue}>{highlight.scoreAway ?? '—'}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {highlight.description && <div style={detailStyles.description}>
        <p style={detailStyles.descriptionText}>{highlight.description}</p>
        {/* Shot/pass display chips retained here, disabled at the user's request.
        <div style={detailStyles.statsRow}>
          {['Shots', 'Pass%', 'Tackles'].map((stat) => (
            <div key={stat} style={detailStyles.statChip}>
              <span style={detailStyles.statText}>{stat}</span>
            </div>
          ))}
        </div>
        */}
      </div>}

      <div style={detailStyles.relatedSection}>
        <p style={detailStyles.relatedTitle}>Other Key Moments</p>
        <div style={detailStyles.relatedRow}>
          {['52\'', '68\'', '83\''].map((time, i) => (
            <div key={i} style={detailStyles.relatedItem}>
              <div style={detailStyles.relatedThumb}>
                <span style={detailStyles.relatedTime}>{time}</span>
                <div style={detailStyles.relatedPlay}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.white} strokeWidth="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polygon points="10 8 16 12 10 16 10 8"></polygon>
                  </svg>
                </div>
              </div>
              <p style={detailStyles.relatedTitle2}>Key Moment</p>
              <p style={detailStyles.relatedSubtitle}>Description</p>
            </div>
          ))}
        </div>
      </div>

      <div style={detailStyles.actionRow}>
        <button style={detailStyles.actionButton}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9e9e9e" strokeWidth="2">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
          </svg>
          Save Clip
        </button>
        <button style={detailStyles.actionButtonPrimary}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.white} strokeWidth="2">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
            <polyline points="16 6 12 2 8 6"></polyline>
            <line x1="12" y1="2" x2="12" y2="15"></line>
          </svg>
          Quick Export
        </button>
      </div>
    </div>
  );
}

// Styles for the list and detail screens.
// 3. Styles
// #region Styles
const listStyles = {
  aiLabel: { fontFamily: FontFamily, fontSize: '10px', fontWeight: 'bold', color: AppColors.primary, letterSpacing: '1px' },
  loadingText: { fontFamily: FontFamily, color: '#9e9e9e' },
  emptyTitle: { fontFamily: FontFamily, fontSize: '16px', fontWeight: 'bold', color: AppColors.textPrimary, marginBottom: '8px' },
  emptyText: { fontFamily: FontFamily, fontSize: '13px', color: '#9e9e9e' },
  summaryLabel: { fontFamily: FontFamily, fontSize: '11px', fontWeight: 'bold', color: AppColors.primary, letterSpacing: '1px' },
  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    fontFamily: FontFamily,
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
  matchSummary: {
    padding: '8px 24px 16px',
    textAlign: 'center',
  },
  summaryBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '8px 16px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '20px',
  },
  highlightsList: {
    padding: '0 16px',
    maxWidth: '800px',
    margin: '0 auto',
  },
  emptyState: {
    textAlign: 'center',
    padding: '48px 24px',
  },
  uploadCTA: {
    marginTop: '16px',
    padding: '12px 24px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    border: 'none',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    cursor: 'pointer',
  },
  highlightCard: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    marginBottom: '16px',
    padding: '16px',
    border: '1px solid #e0e0e0',
    cursor: 'pointer',
  },
  cardHeaderRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  cardTitle: {
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  cardEvent: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    margin: 0,
  },
  cardPlayer: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#9e9e9e',
    margin: 0,
  },
  aiSummary: {
    padding: '12px',
    backgroundColor: AppColors.backgroundLight,
    borderRadius: '8px',
    borderLeft: `4px solid ${AppColors.primary}`,
    marginTop: '12px',
  },
  aiHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    marginBottom: '4px',
  },
  aiText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#757575',
    lineHeight: 1.4,
    margin: 0,
  },
  videoContainer: {
    marginTop: '12px',
    borderRadius: '12px',
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  videoPlayer: {
    width: '100%',
    aspectRatio: '16 / 9',
    objectFit: 'contain',
    borderRadius: '12px',
    display: 'block',
  },
};

const detailStyles = {
  clipVideo: { width: '100%', height: '100%', objectFit: 'contain', borderRadius: '16px' },
  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    fontFamily: FontFamily,
    paddingBottom: '20px',
  },
  topBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px',
  },
  topButton: {
    width: '40px',
    height: '40px',
    backgroundColor: AppColors.white,
    borderRadius: '50%',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
  },
  topCenter: {
    textAlign: 'center',
  },
  topTitle: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    letterSpacing: '2px',
    color: AppColors.textPrimary,
    margin: 0,
  },
  topSubtitle: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: AppColors.textSecondary,
    margin: 0,
  },
  videoPlayer: {
    padding: '0 16px',
    width: '100%',
    maxWidth: '1000px',
    margin: '0 auto',
  },
  videoContainer: {
    aspectRatio: '16 / 9',
    background: 'linear-gradient(135deg, #1a1a2e, #16213e, #0f3460)',
    borderRadius: '16px',
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noVideoFallback: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    width: '100%',
    height: '100%',
  },
  noVideoText: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: '13px',
    fontFamily: FontFamily,
    margin: 0,
    textAlign: 'center',
  },
  eventDetails: {
    padding: '16px',
  },
  eventHeader: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    padding: '20px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
    display: 'flex',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
  },
  eventInfo: {
    flex: 1,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  aiBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 8px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '6px',
    marginBottom: '8px',
  },
  eventTitle: {
    fontFamily: FontFamily,
    fontSize: '20px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    margin: '0 0 4px 0',
  },
  eventMeta: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.textSecondary,
  },
  scoreNotice: { fontSize: 14, textAlign: 'center', fontWeight: 600 },
  scoreBoxes: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  scoreBox: {
    width: '50px',
    backgroundColor: AppColors.backgroundLight,
    borderRadius: '10px',
    padding: '8px',
    textAlign: 'center',
    border: `1px solid ${AppColors.primary}33`,
  },
  scoreTeam: {
    fontFamily: FontFamily,
    fontSize: '10px',
    fontWeight: 'bold',
    color: AppColors.primary,
  },
  scoreValue: {
    fontFamily: FontFamily,
    fontSize: '18px',
    fontWeight: '800',
    color: AppColors.textPrimary,
  },
  scoreDivider: {
    width: '1px',
    height: '12px',
    backgroundColor: '#e0e0e0',
    margin: '4px auto',
  },
  description: {
    padding: '16px',
  },
  descriptionText: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.textPrimary,
    lineHeight: 1.5,
    marginBottom: '16px',
  },
  statsRow: {
    display: 'flex',
    gap: '12px',
    overflowX: 'auto',
  },
  statChip: {
    padding: '8px 12px',
    backgroundColor: AppColors.backgroundLight,
    borderRadius: '12px',
    border: `1px solid ${AppColors.primary}1A`,
  },
  statText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '500',
    color: AppColors.textPrimary,
  },
  relatedSection: {
    padding: '16px',
  },
  relatedTitle: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    marginBottom: '12px',
  },
  relatedRow: {
    display: 'flex',
    gap: '12px',
    overflowX: 'auto',
  },
  relatedItem: {
    width: '130px',
    flexShrink: 0,
  },
  relatedThumb: {
    height: '80px',
    backgroundColor: '#e0e0e0',
    borderRadius: '12px',
    position: 'relative',
    marginBottom: '8px',
  },
  relatedTime: {
    position: 'absolute',
    bottom: '4px',
    right: '4px',
    padding: '2px 6px',
    backgroundColor: 'rgba(0,0,0,0.54)',
    borderRadius: '4px',
    fontFamily: FontFamily,
    fontSize: '8px',
    fontWeight: 'bold',
    color: AppColors.white,
  },
  relatedPlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  relatedTitle2: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    margin: '0 0 4px 0',
  },
  relatedSubtitle: {
    fontFamily: FontFamily,
    fontSize: '10px',
    color: '#9e9e9e',
    margin: 0,
  },
  actionRow: {
    padding: '16px',
    display: 'flex',
    gap: '12px',
    flexWrap: 'wrap',
  },
  actionButton: {
    flex: '1 1 128px',
    minHeight: '48px',
    backgroundColor: AppColors.white,
    borderRadius: '24px',
    border: '1px solid #e0e0e0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
  },
  actionButtonPrimary: {
    flex: '1 1 128px',
    minHeight: '48px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
  },
};

const highlightsCss = `
/* Home > Highlights */
.home-highlights { max-width: 1120px; margin: auto; padding: 16px 16px 40px; }
.home-highlights > header {
  display: grid;
  grid-template-columns: 40px 1fr 40px;
  align-items: center;
  text-align: center;
}
.home-highlights .video-chips {
  position: sticky;
  top: 0;
  z-index: 1;
  justify-content: center;
  padding: 16px 0 12px;
  background: var(--background-light);
}
.home-highlights > p { text-align: center; color: #526056; font-size: 14px; margin: 0 0 16px; }
.home-highlights > p button { color: #11632b; font-weight: 600; text-decoration: underline; }
.home-highlights .history-event { background: white; }
.home-highlights .history-event header { flex-wrap: wrap; gap: 6px 12px; }
.home-highlights .history-event header span { color: #526056; font-size: 12px; }
/* One video per row on phones. Wider screens have space for two. */
@media (min-width: 740px) {
  .home-highlights .history-event-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .home-highlights { padding: 12px 12px 20px; }
  .home-highlights > header { grid-template-columns: 44px 1fr 44px; }
  .home-highlights > header a { min-height: 44px; min-width: 44px; }
  .home-highlights .video-chips {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    padding: 12px 0;
  }
  .home-highlights .video-chips:has(button:nth-child(4)) {
    grid-auto-flow: row;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .home-highlights .video-chips button { min-height: 44px; padding: 8px 5px; }
  .home-highlights > p { margin-bottom: 12px; }
  .home-highlights .history-event header { gap: 2px 8px; }
}
@media (max-height: 480px) {
  .home-highlights .video-chips { position: static; }
}
`;
// #endregion

export { MatchHighlightsList, ExpandedHighlightView };
