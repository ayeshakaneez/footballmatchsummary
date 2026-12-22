import { useState, useEffect } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { fetchAllMatches } from '../services/api';
import { unassignedGoalNotice } from '../services/eventVisibility';
import { ClipScore, MatchActions, MatchHistoryLinks } from '../components/MatchCard';
import useFavorites from '../services/favorites';

function MatchHistoryScreen({ favoritesOnly = false }) {
  // 1. Logic
  const navigate = useNavigate();
  const flags = useOutletContext();
  const favorites = useFavorites(flags);
  // History and Favorites use the same match list. Only the visible cards change.
  const [savedMatches, setSavedMatches] = useState([]);
  const [status, setStatus] = useState('loading');

  // Open Favorites at the top even if you scrolled down in Match History.
  useEffect(() => {
    if (favoritesOnly) window.scrollTo(0, 0);
  }, [favoritesOnly]);

  // Ask api.js for the saved matches on the first visit and on Try Again.
  useEffect(() => {
    if (status !== 'loading') return;
    // Ignore a late reply after leaving this screen.
    let active = true;

    async function loadMatches() {
      try {
        const data = await fetchAllMatches();
        if (!active) return;
        setSavedMatches(data || []);
        setStatus('ready');
      } catch (error) {
        if (!active) return;
        console.error('Error loading matches:', error);
        setStatus('error');
      }
    }

    loadMatches();
    return () => {
      active = false;
    };
  }, [status]);

  function removeCard(deletedMatch) {
    setSavedMatches(currentMatches => {
      return currentMatches.filter(match => match !== deletedMatch);
    });
    favorites.forgetDeleted(deletedMatch);
  }

  // Click a card. Match 25 travels in state. A batch ID goes in the URL.
  function openMatch(match) {
    if (match.batchId) {
      const url = '/summary/batch/' + encodeURIComponent(match.batchId);
      navigate(url, { state: { fromFavorites: favoritesOnly } });
      return;
    }

    navigate('/summary', {
      state: { matchId: match.matchId, fromFavorites: favoritesOnly },
    });
  }

  // Decide which cards this page can show.
  if (favoritesOnly) {
    if (favorites.enabled === false || flags.loadFailed) {
      return <EmptyFavorites disabled />;
    }

    if (favorites.status === 'signin' || favorites.status === 'error') {
      return <EmptyFavorites status={favorites.status} />;
    }

    if (!favorites.enabled || favorites.status === 'loading') return <LoadingState />;
  }

  if (status === 'loading') return <LoadingState />;
  if (status === 'error' && savedMatches.length === 0) {
    return <ErrorState onRetry={() => setStatus('loading')} />;
  }

  let title = 'Match History';
  let backPage = '/home';
  let matches = savedMatches;
  if (favoritesOnly) {
    title = 'Favorites';
    backPage = '/predictions';
    matches = savedMatches.filter(favorites.isFavorite);
  }

  if (matches.length === 0) {
    if (favoritesOnly) return <EmptyFavorites />;
    return <EmptyState />;
  }

  const showPerformance = flags.player_performance || flags.team_performance;
  let totalEvents = 0;
  for (const match of matches) {
    totalEvents += match.eventCount || 0;
  }

  // 2. Screen (JSX)
  // React runs this once for each card in matches.map(renderMatch).
  function renderMatch(match) {
    const cardId = match.batchId || match.matchId;
    const teamA = match.teams?.[0]?.teamName || 'Team A';
    const teamB = match.teams?.[1]?.teamName || 'Team B';
    const scoreA = match.play?.[0]?.score ?? 0;
    const scoreB = match.play?.[1]?.score ?? 0;

    const events = match.events || [];
    const eventCount = match.eventCount || 0;
    const goals = events.filter(event => event.eventType === 'goal').length;
    const fouls = events.filter(event => event.eventType === 'foul').length;
    const goalText = goals === 1 ? '1 goal' : goals + ' goals';
    const foulText = fouls === 1 ? '1 foul' : fouls + ' fouls';

    let date = 'Unknown date';
    if (match.matchDate) date = new Date(match.matchDate).toLocaleDateString();
    let location = match.location || '';
    if (location === 'Uploaded videos') location = 'Uploaded video';

    return (
      <div
        key={cardId}
        style={styles.card}
        onClick={() => openMatch(match)}
      >
        {/* Card Header */}
        <div style={styles.cardHeader}>
          <div style={styles.aiBadge}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
            </svg>
            <span style={styles.aiBadgeText}>AI Analyzed</span>
          </div>
          <div className="match-card-actions">
            <span style={styles.matchDate}>{date}</span>
            <MatchActions
              match={match}
              favorites={favorites}
              favoritesOnly={favoritesOnly}
              allowDelete={flags.delete_match}
              onDeleted={removeCard}
            />
          </div>
        </div>

        {/* Teams Row */}
        <div style={styles.teamsRow}>
          <Team name={teamA} />

          <div style={styles.scoreSection}>
            <div style={styles.scoreBox}>
              <ClipScore notice={unassignedGoalNotice(match)}>
                <span style={styles.scoreNumber}>{scoreA}</span>
                <span style={styles.scoreDash}>–</span>
                <span style={styles.scoreNumber}>{scoreB}</span>
              </ClipScore>
            </div>
            <span style={styles.matchLocation}>{location}</span>
          </div>

          <Team name={teamB} away />
        </div>

        {/* Events Info */}
        <div style={styles.eventsRow}>
          <div style={styles.eventChip}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
              <circle cx="12" cy="12" r="10"></circle>
              <polygon points="10 8 16 12 10 16 10 8"></polygon>
            </svg>
            <span style={styles.eventChipText}>{eventCount} events detected</span>
          </div>
          <span style={styles.eventChipText}>{goalText} · {foulText}</span>
        </div>
        {/* Edit here to place a new button under the score on every card. */}
        <MatchHistoryLinks
          match={match}
          showEventsButton={flags.show_history_events}
          fromFavorites={favoritesOnly}
        />
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <style>{historyCss}</style>
      {/* Header */}
      <div style={styles.header}>
        <button style={styles.backButton} aria-label="Back" onClick={() => navigate(backPage)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
            <path d="M15 18l-6-6 6-6"></path>
          </svg>
        </button>
        <h1 style={styles.headerTitle}>{title}</h1>
        {showPerformance ? (
          <Link className="history-performance" to="/performance">Performance</Link>
        ) : <div style={styles.headerSpacer} />}
      </div>

      {/* Stats Bar */}
      <div style={styles.statsBar}>
        <div style={styles.statItem}>
          <span style={styles.statNumber}>{matches.length}</span>
          <span style={styles.statLabel}>{matches.length === 1 ? 'Match' : 'Matches'}</span>
        </div>
        <div style={styles.statDivider} />
        <div style={styles.statItem}>
          <span style={styles.statNumber}>
            {totalEvents}
          </span>
          <span style={styles.statLabel}>Events</span>
        </div>
        <div style={styles.statDivider} />
        <div style={styles.statItem}>
          <span style={styles.statNumber}>AI</span>
          <span style={styles.statLabel}>Powered</span>
        </div>
      </div>

      {/* Match Cards */}
      <div style={styles.list}>
        {matches.map(renderMatch)}
      </div>
    </div>
  );
}

function Team({ name, away }) {
  const logo = away ? awayLogo : styles.teamLogo;
  const color = away ? '#9e9e9e' : AppColors.primary;
  return (
    <div style={styles.teamInfo}>
      <div style={logo}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
        </svg>
      </div>
      <p style={styles.teamName}>{name}</p>
    </div>
  );
}

function LoadingState() {
  return (
    <div style={styles.centerState}>
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
        <line x1="12" y1="2" x2="12" y2="6"></line>
        <line x1="12" y1="18" x2="12" y2="22"></line>
        <line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line>
        <line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line>
        <line x1="2" y1="12" x2="6" y2="12"></line>
        <line x1="18" y1="12" x2="22" y2="12"></line>
        <line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line>
        <line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line>
        <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite" />
      </svg>
      <p style={styles.loadingText}>
        Loading match data...
      </p>
    </div>
  );
}

function ErrorState({ onRetry }) {
  return (
    <div style={styles.centerState}>
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#f44336" strokeWidth="2">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9" y2="15"></line>
        <line x1="9" y1="9" x2="15" y2="15"></line>
      </svg>
      <p style={styles.errorTitle}>
        Failed to load matches
      </p>
      <p style={styles.errorText}>
        Make sure the C# API is running
      </p>
      <button style={styles.retryButton} onClick={onRetry}>Try Again</button>
    </div>
  );
}

function EmptyFavorites({ disabled = false, status }) {
  if (status === 'signin') {
    return (
      <div className="empty-favorites" style={styles.centerState}>
        <style>{historyCss}</style>
        <h1>Sign in to see your favorites</h1>
        <Link style={styles.uploadButton} to="/signin">Sign In</Link>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="empty-favorites" style={styles.centerState}>
        <style>{historyCss}</style>
        <h1>Could not load favorites</h1>
        <button style={styles.uploadButton} onClick={() => window.location.reload()}>Try Again</button>
      </div>
    );
  }

  return (
    <div className="empty-favorites" style={styles.centerState}>
      <style>{historyCss}</style>
      <h1>{disabled ? 'Favorites unavailable' : 'No favorites yet'}</h1>
      {!disabled && <p>Tap the star on a match in Home or Match History to save it here.</p>}
      <Link style={styles.uploadButton} to="/predictions">View Match History</Link>
    </div>
  );
}

function EmptyState() {
  const navigate = useNavigate();
  return (
    <div style={styles.centerState}>
      <p style={styles.emptyTitle}>
        No matches analyzed yet
      </p>
      <p style={styles.emptyText}>
        Upload a match video and let AI analyze the key moments, events, and tactical patterns.
      </p>
      <button style={styles.uploadButton} onClick={() => navigate('/upload')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="17 8 12 3 7 8"></polyline>
          <line x1="12" y1="3" x2="12" y2="15"></line>
        </svg>
        Upload Match Video
      </button>
    </div>
  );
}

// 3. Styles
// #region Styles
const styles = {
  headerSpacer: { width: '40px' },
  loadingText: { fontFamily: FontFamily, fontSize: '16px', color: '#9e9e9e', marginTop: '16px' },
  errorTitle: { fontFamily: FontFamily, fontSize: '16px', color: AppColors.textPrimary, marginTop: '16px' },
  errorText: { fontFamily: FontFamily, fontSize: '13px', color: '#9e9e9e', marginTop: '4px' },
  emptyTitle: { fontFamily: FontFamily, fontSize: '18px', fontWeight: 'bold', color: AppColors.textPrimary, marginTop: '16px' },
  emptyText: { fontFamily: FontFamily, fontSize: '13px', color: '#9e9e9e', marginTop: '8px', textAlign: 'center', maxWidth: '260px' },
  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    fontFamily: FontFamily,
    paddingBottom: '40px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px',
  },
  backButton: {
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
  statsBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '24px',
    padding: '16px 20px',
    margin: '0 16px 16px',
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
  },
  statItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  statNumber: {
    fontFamily: FontFamily,
    fontSize: '20px',
    fontWeight: '800',
    color: AppColors.primary,
  },
  statLabel: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: '#9e9e9e',
    marginTop: '2px',
  },
  statDivider: {
    width: '1px',
    height: '32px',
    backgroundColor: '#e0e0e0',
  },
  list: {
    padding: '0 16px',
  },
  card: {
    backgroundColor: AppColors.white,
    borderRadius: '20px',
    marginBottom: '16px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    overflow: 'hidden',
    cursor: 'pointer',
    transition: 'transform 0.15s ease',
  },
  cardHeader: {
    padding: '16px 20px 8px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aiBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '12px',
  },
  aiBadgeText: {
    fontFamily: FontFamily,
    fontSize: '11px',
    fontWeight: 'bold',
    color: AppColors.primary,
  },
  matchDate: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#9e9e9e',
  },
  teamsRow: {
    padding: '16px 20px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  teamInfo: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '80px',
  },
  teamLogo: {
    width: '56px',
    height: '56px',
    backgroundColor: '#f5f5f5',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '8px',
  },
  teamName: {
    fontFamily: FontFamily,
    fontSize: '13px',
    fontWeight: '600',
    color: AppColors.textPrimary,
    textAlign: 'center',
    margin: 0,
  },
  scoreSection: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  scoreBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  scoreNumber: {
    fontFamily: FontFamily,
    fontSize: '32px',
    fontWeight: '800',
    color: AppColors.textPrimary,
  },
  scoreDash: {
    fontFamily: FontFamily,
    fontSize: '24px',
    fontWeight: '300',
    color: '#bdbdbd',
  },
  matchLocation: {
    fontFamily: FontFamily,
    fontSize: '10px',
    color: '#bdbdbd',
    marginTop: '4px',
  },
  eventsRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 20px 16px',
    borderTop: '1px solid #f5f5f5',
  },
  eventChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    backgroundColor: `${AppColors.primary}0D`,
    borderRadius: '20px',
  },
  eventChipText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '500',
    color: AppColors.primary,
  },
  centerState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '80vh',
    padding: '24px',
    fontFamily: FontFamily,
  },
  retryButton: {
    marginTop: '20px',
    padding: '12px 32px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    border: 'none',
    cursor: 'pointer',
  },
  uploadButton: {
    marginTop: '24px',
    padding: '14px 28px',
    backgroundColor: AppColors.primary,
    borderRadius: '24px',
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
    border: 'none',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    boxShadow: `0 4px 12px ${AppColors.primary}33`,
  },
};

const awayLogo = { ...styles.teamLogo, opacity: 0.6 };

const historyCss = `
.empty-favorites { text-align: center; }
.empty-favorites h1 { font-size: 22px; }
.empty-favorites p { max-width: 330px; margin-top: 10px; line-height: 1.6; color: #536256; }

.history-performance {
  font-size: 14px;
  font-weight: 600;
  color: #17612c;
  padding: 9px 15px;
  border: 1px solid #b4dec1;
  border-radius: 24px;
  background: #f0faf2;
}
@media (max-width: 400px) {
  .history-performance { padding-inline: 9px; font-size: 12px; }
}
`;
// #endregion

export default MatchHistoryScreen;
