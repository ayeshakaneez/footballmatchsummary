import { useState, useEffect } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { fetchAllMatches } from '../services/api';
import useFavorites from '../services/favorites';
import MatchCard, { PerformanceButton } from './MatchCard';
import MatchTotals from './MatchTotals';

// Home shows a short preview. A full page adds the heading and stats bar.
export default function MatchList({
  limit,
  home = false,
  favoritesOnly = false,
  showEvents = !home,
  page = false,
}) {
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
    setSavedMatches(current => current.filter(match => match !== deletedMatch));
    favorites.forgetDeleted(deletedMatch);
  }

  if (favoritesOnly) {
    if (favorites.enabled === false || flags.loadFailed) {
      return <FavoritesMessage title="Favorites unavailable" />;
    }
    if (favorites.status === 'signin') {
      return <FavoritesMessage title="Sign in to see your favorites" signIn />;
    }
    if (favorites.status === 'error') {
      return <FavoritesMessage title="Could not load favorites" retry />;
    }
  }

  const loadingFavorites = favoritesOnly && (!favorites.enabled || favorites.status === 'loading');
  if (home && status === 'loading') {
    return (
      <div style={homeStyles.emptyState}>
        <p style={homeStyles.emptyTitle}>Loading matches...</p>
      </div>
    );
  }

  if (status === 'loading' || loadingFavorites) {
    return (
      <div key="loading" style={styles.centerState}>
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

  if (!home && status === 'error' && savedMatches.length === 0) {
    return (
      <div key="error" style={styles.centerState}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#f44336" strokeWidth="2">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="15" y1="9" x2="9" y2="15"></line>
          <line x1="9" y1="9" x2="15" y2="15"></line>
        </svg>
        <p style={styles.errorTitle}>
          Failed to load matches
        </p>
        <p style={styles.errorText}>
          Make sure the Footy AI API is running
        </p>
        <button style={styles.retryButton} onClick={() => setStatus('loading')}>Try Again</button>
      </div>
    );
  }

  // Decide which matches to show before making any cards.
  let title = 'Match History';
  let backPage = '/home';
  let matches = savedMatches;
  if (favoritesOnly) {
    title = 'Favorites';
    backPage = '/predictions';
    matches = savedMatches.filter(favorites.isFavorite);
  }

  if (limit != null) matches = matches.slice(0, limit);

  if (home && matches.length === 0) {
    return (
      <div style={homeStyles.emptyState}>
        <p style={homeStyles.emptyTitle}>No recent matches</p>
        <p style={homeStyles.emptySubtitle}>Upload a match to get started</p>
      </div>
    );
  }

  if (favoritesOnly && matches.length === 0) {
    return <FavoritesMessage title="No favorites yet" empty />;
  }

  if (matches.length === 0) {
    return (
      <div key="empty" style={styles.centerState}>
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

  // 2. Give each card one match from the list.
  const cards = [];
  for (const match of matches) {
    cards.push(
      <MatchCard
        key={match.batchId || match.matchId || match.M_id}
        match={match}
        home={home}
        favoritesOnly={favoritesOnly}
        favorites={favorites}
        onDeleted={removeCard}
        showEvents={showEvents}
      />
    );
  }

  if (!page) return cards;

  const showPerformance = flags.player_performance || flags.team_performance;
  // Show the header, totals and the cards made in the loop above.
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
        {showPerformance && <PerformanceButton />}
        {!showPerformance && <div style={styles.headerSpacer} />}
      </div>
      {/* To show the optional goals and fouls totals, uncomment the next line. */}
      {/* <MatchTotals matches={matches} /> */}
      <MatchTotals matches={matches} statsBar />

      {/* Match Cards */}
      <div style={styles.list}>
        {cards}
      </div>
    </div>
  );
}

// Every message in Favorites uses the same layout and one action.
function FavoritesMessage({ title, signIn, retry, empty }) {
  let action = <Link style={styles.uploadButton} to="/predictions">View Match History</Link>;
  if (signIn) {
    action = <Link style={styles.uploadButton} to="/signin">Sign In</Link>;
  } else if (retry) {
    action = <button style={styles.uploadButton} onClick={() => window.location.reload()}>Try Again</button>;
  }

  return (
    <div className="empty-favorites" style={styles.centerState}>
      <style>{historyCss}</style>
      <h1>{title}</h1>
      {empty && <p>Tap the star on a match in Home or Match History to save it here.</p>}
      {action}
    </div>
  );
}

// 3. Styles
// #region Styles
const homeStyles = {
  emptyState: {
    padding: '32px',
    textAlign: 'center',
  },
  emptyTitle: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: '#bdbdbd',
    marginBottom: '4px',
  },
  emptySubtitle: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#e0e0e0',
  },
};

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
  list: {
    padding: '0 16px',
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
