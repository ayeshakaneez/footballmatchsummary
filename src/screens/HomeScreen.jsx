import { Link, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import MatchList from '../components/MatchList';

// 1. Logic
function HomeScreen() {
  const flags = useOutletContext();

  // Add Home buttons here. The number of visible buttons controls the layout.
  const actions = [
    { label: 'Upload Match', path: '/upload', icon: 'upload' },
    { label: 'AI Analysis', path: '/predictions', icon: 'analysis' },
  ];
  if (flags.player_performance || flags.team_performance) {
    actions.push({ label: 'Performance', path: '/performance', icon: 'performance' });
  }

  const hasHighlights = flags.all_match_highlights || flags.master_highlights;
  if (flags.home_highlights && hasHighlights) {
    actions.push({ label: 'Highlights', path: '/highlights', icon: 'highlights' });
  }

  let actionsClass = 'home-quick-actions';
  if (actions.length === 3) actionsClass += ' three-actions';

  // Home page
  return (
    <div style={styles.container}>
      <style>{homeCss}</style>
      <div style={styles.scrollContainer}>
        <div className="home-content">
          {/* Welcome and app name */}
          <div style={styles.header}>
            <div style={styles.headerRow}>
              <div style={styles.headerColumn}>
                <p style={styles.welcomeText}>Welcome back</p>
                <div style={styles.titleRow}>
                  <span style={styles.titleFooty}>Footy</span>
                  <span style={styles.titleAI}>AI</span>
                </div>
              </div>
              <div style={styles.headerIcons}>
                <div style={styles.iconButton}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                    <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                  </svg>
                </div>
                <div style={styles.iconButton}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.textPrimary} strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                    <circle cx="12" cy="7" r="4"></circle>
                  </svg>
                </div>
              </div>
            </div>
          </div>
          <div className="home-overview">
            <section className="home-actions-section" aria-labelledby="home-actions-title">
              <div className="home-recent-heading">
                <h2 id="home-actions-title">Quick Actions</h2>
                {flags.player_reference_images && (
                  <Link style={styles.seeAll} to="/player-photos">Player photos</Link>
                )}
              </div>
              <div className={actionsClass}>
                {actions.map(action => (
                  <Link key={action.path} className="home-quick-action" to={action.path}>
                    <ActionIcon name={action.icon} />
                    <span>{action.label}</span>
                  </Link>
                ))}
              </div>
            </section>

            {/* Change limit below to show more recent matches. */}
            <section aria-labelledby="home-recent-title">
              <div className="home-recent-heading">
                <h2 id="home-recent-title">Recent Matches</h2>
                <Link style={styles.seeAll} to="/predictions">See All</Link>
              </div>

              <MatchList home limit={5} />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}


// Keep icon artwork separate from the button labels and links.
function ActionIcon({ name }) {
  if (name === 'analysis') {
    return (
      <span className="home-quick-action-icon home-quick-action-analysis">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9C27B0" strokeWidth="2">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
        </svg>
      </span>
    );
  }
  if (name === 'performance') {
    return (
      <span className="home-quick-action-icon home-performance-icon">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3 3v18h18 M8 16v-4 M13 16V5 M18 16V9" />
        </svg>
      </span>
    );
  }
  if (name === 'highlights') {
    return (
      <span className="home-quick-action-icon home-highlights-icon">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <polygon points="10 8 16 12 10 16 10 8" />
        </svg>
      </span>
    );
  }
  return (
    <span className="home-quick-action-icon">
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
        <polyline points="17 8 12 3 7 8"></polyline>
        <line x1="12" y1="3" x2="12" y2="15"></line>
      </svg>
    </span>
  );
}

// 3. Styles
// #region Styles
const styles = {
  headerIcons: { display: 'flex', gap: '12px' },
  container: {
    backgroundColor: AppColors.backgroundLight,
    minHeight: '100vh',
    fontFamily: FontFamily,
  },
  scrollContainer: {
    height: 'calc(100vh - 60px)',
    overflowY: 'auto',
  },
  header: {
    padding: '20px 0',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerColumn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  welcomeText: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: '#9e9e9e',
    margin: 0,
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginTop: '4px',
  },
  titleFooty: {
    fontFamily: FontFamily,
    fontSize: '24px',
    fontWeight: 'bold',
    color: AppColors.textPrimary,
  },
  titleAI: {
    fontFamily: FontFamily,
    fontSize: '24px',
    fontWeight: 'bold',
    color: AppColors.primary,
  },
  iconButton: {
    width: '44px',
    height: '44px',
    backgroundColor: AppColors.white,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
    cursor: 'pointer',
  },
  seeAll: {
    fontFamily: FontFamily,
    fontSize: '14px',
    color: AppColors.primary,
    fontWeight: '600',
    cursor: 'pointer',
  },
};

const homeCss = `
.home-content {
  max-width: 1240px;
  margin-inline: auto;
  padding: 0 clamp(16px, 3vw, 36px) 80px;
}

.home-overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: clamp(20px, 3vw, 32px);
}

.home-overview h2 {
  font-size: 18px;
  line-height: 1.4;
}

.home-actions-section > h2,
.home-recent-heading {
  margin-bottom: 14px;
}

.home-recent-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.home-quick-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.home-quick-actions.three-actions { grid-template-columns: repeat(3, minmax(0, 1fr)); }

@media (min-width: 720px) {
  .home-overview { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  .home-actions-section { position: sticky; top: 20px; }
}

.home-quick-action {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  gap: 12px;
  padding: 12px;
  border-radius: 16px;
  background: var(--white);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
  color: var(--text-primary);
  text-align: center;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}

.home-quick-action-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: #13ec371a;
}

.home-quick-action-analysis {
  background: rgba(156, 39, 176, 0.1);
}

.home-quick-action-icon.home-performance-icon {
  color: #1564bf;
  background: #e8f2ff;
}
.home-highlights-icon { color: #bc5905; background: #fff0db; }
.three-actions .home-quick-action { padding-inline: 4px; }

@media (max-width: 1020px) {
  .home-quick-actions.three-actions { gap: 8px; }
  .three-actions .home-quick-action {
    padding: 4px;
    gap: 6px;
    font-size: 12px;
    min-width: 0;
  }
  .three-actions .home-quick-action-icon { width: 40px; height: 40px; }
}

.home-quick-action:hover {
  box-shadow: 0 3px 12px rgba(16, 34, 19, 0.08);
}

.home-quick-action:focus-visible {
  outline: 3px solid #287544;
  outline-offset: 2px;
}
`;
// #endregion

export default HomeScreen;
