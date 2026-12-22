import { useState, useEffect } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { fetchAllMatches } from '../services/api';
import { countGoalsAndFouls, goalOrFoulDetails, isEventVisible, unassignedGoalNotice } from '../services/eventVisibility';
import { ClipScore, FouledPlayer, MatchActions, MatchHistoryLinks } from '../components/MatchCard';
import useFavorites from '../services/favorites';

// 1. Logic
// Edit here to show more or fewer matches and events on Home.
const recentMatchLimit = 5;
const eventsPerCard = 4;

function HomeScreen() {
  const navigate = useNavigate();
  const flags = useOutletContext();
  const favorites = useFavorites(flags);
  const showPerformance = flags.player_performance || flags.team_performance;
  const hasHighlights = flags.all_match_highlights || flags.master_highlights;
  const showHighlights = flags.home_highlights && hasHighlights;
  let actionCount = 2; // Upload Match and AI Analysis
  if (showPerformance) actionCount++;
  if (showHighlights) actionCount++;
  let actionsClass = 'home-quick-actions';
  if (actionCount === 3) actionsClass += ' three-actions';

  const [recentMatches, setRecentMatches] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(true);

  useEffect(() => {
    async function loadRecentMatches() {
      try {
        const matches = await fetchAllMatches();
        setRecentMatches(matches || []);
      } catch (error) {
        console.error('Error loading recent matches:', error);
        setRecentMatches([]);
      } finally {
        setLoadingMatches(false);
      }
    }
    loadRecentMatches();
  }, []);

  function removeCard(deletedMatch) {
    setRecentMatches(matches => matches.filter(match => match !== deletedMatch));
    favorites.forgetDeleted(deletedMatch);
  }

  function openMatch(match) {
    if (match.batchId) {
      navigate('/summary/batch/' + encodeURIComponent(match.batchId));
    } else {
      // Older saved matches use M_id.
      const matchId = match.matchId || match.M_id;
      navigate('/summary', { state: { matchId } });
    }
  }

  // 2. Screen (JSX) for recent matches and the Home page
  function recentMatchCards() {
    if (loadingMatches) {
      return (
        <div style={styles.emptyState}>
          <p style={styles.emptyTitle}>Loading matches...</p>
        </div>
      );
    }
    if (recentMatches.length === 0) {
      return (
        <div style={styles.emptyState}>
          <p style={styles.emptyTitle}>No recent matches</p>
          <p style={styles.emptySubtitle}>Upload a match to get started</p>
        </div>
      );
    }
    return recentMatches.slice(0, recentMatchLimit).map(renderMatch);
  }

  // One line under EVENTS on a recent match card.
  function renderEvent(event, index, occurrences) {
    const eventType = event.eventType || event.Event_type || event.event || event.type || '';
    const details = goalOrFoulDetails(event, occurrences);
    let eventName = event.eventName || event.Event_name || eventType.replace(/_/g, ' ');
    let description = event.description || event.Description;
    if (details) {
      eventName = details.label || eventName;
      description = details.player + ' · ' + details.team;
    }
    return (
      <div key={event.eventId || event.E_id || index} style={styles.eventItem}>
        <div style={styles.eventContent}>
          <span style={styles.eventName}>{eventName}</span>
          {description && (
            <span style={styles.eventDesc}>{description}</span>
          )}
          <FouledPlayer player={details?.fouledPlayer} />
        </div>
      </div>
    );
  }

  // One complete card. The key identifies it and onClick opens it.
  function renderMatch(match) {
    const teams = match.teams || [];
    const plays = match.play || [];
    const events = (match.events || []).filter(isEventVisible);
    const teamA = teams[0]?.teamName || teams[0]?.T_name || 'Team A';
    const teamB = teams[1]?.teamName || teams[1]?.T_name || 'Team B';
    const scoreA = plays[0]?.score ?? 0;
    const scoreB = plays[1]?.score ?? 0;
    const previewEvents = events.slice(0, eventsPerCard);
    const remainingEvents = events.length - previewEvents.length;
    const { goalCount, foulCount } = countGoalsAndFouls(events);
    const matchId = match.matchId || match.M_id;
    const matchDate = match.matchDate || match.M_date || 'Recent';

    return (
      <div
        key={match.batchId || matchId}
        style={styles.matchCard}
        onClick={() => openMatch(match)}
      >
        {/* Match Header */}
        <div style={styles.matchCardHeader}>
          <div style={styles.matchBadge}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
            </svg>
            <span style={styles.matchBadgeText}>AI Analyzed</span>
          </div>
          <div className="match-card-actions">
            <span style={styles.matchDate}>{matchDate}</span>
            <MatchActions
              match={match}
              favorites={favorites}
              allowDelete={flags.delete_match}
              onDeleted={removeCard}
            />
          </div>
        </div>

        {/* Teams + Score */}
        <div style={styles.matchTeamsRow}>
          <div style={styles.matchTeam}>
            <div style={styles.teamCircle}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              </svg>
            </div>
            <span style={styles.matchTeamName}>{teamA}</span>
          </div>
          <div style={styles.matchScore}>
            <ClipScore notice={unassignedGoalNotice(match)}>
              <span style={styles.matchScoreNum}>{scoreA}</span>
              <span style={styles.matchScoreDash}>–</span>
              <span style={styles.matchScoreNum}>{scoreB}</span>
            </ClipScore>
          </div>
          <div style={styles.matchTeam}>
            <div style={awayCircle}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9e9e9e" strokeWidth="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              </svg>
            </div>
            <span style={styles.matchTeamName}>{teamB}</span>
          </div>
        </div>

        {/* Stats Chips */}
        {events.length > 0 && (
          <div style={styles.statsChipsRow}>
            {goalCount > 0 && (
              <div style={styles.statsChip}>
                <span style={styles.statsChipText}>{goalCount} Goal{goalCount > 1 ? 's' : ''}</span>
              </div>
            )}
            {foulCount > 0 && (
              <div style={foulChip}>
                <span style={foulChipText}>{foulCount} Foul{foulCount > 1 ? 's' : ''}</span>
              </div>
            )}
            <div style={totalChip}>
              <span style={totalChipText}>{events.length} Total</span>
            </div>
          </div>
        )}

        {/* Event Timeline */}
        {events.length > 0 && (
          <div style={styles.eventTimeline}>
            <p style={styles.eventTimelineTitle}>EVENTS</p>
            {previewEvents.map((event, index) => renderEvent(event, index, match.occurBy))}
            {remainingEvents > 0 && (
              <p style={styles.moreEvents}>+{remainingEvents} more events</p>
            )}
          </div>
        )}

        {/* Link to the full match */}
        <MatchHistoryLinks match={match} />
      </div>
    );
  }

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
            {/* Add a Home button beside Upload and Performance here. */}
            <section className="home-actions-section" aria-labelledby="home-actions-title">
              <div className="home-recent-heading">
                <h2 id="home-actions-title">Quick Actions</h2>
                {flags.player_reference_images && (
                  <Link style={styles.seeAll} to="/player-photos">Player photos</Link>
                )}
              </div>
              <div className={actionsClass}>
                <Link className="home-quick-action" to="/upload">
                  <span className="home-quick-action-icon">
                    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="17 8 12 3 7 8"></polyline>
                      <line x1="12" y1="3" x2="12" y2="15"></line>
                    </svg>
                  </span>
                  <span>Upload Match</span>
                </Link>
                <Link className="home-quick-action" to="/predictions">
                  <span className="home-quick-action-icon home-quick-action-analysis">
                    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9C27B0" strokeWidth="2">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path>
                    </svg>
                  </span>
                  <span>AI Analysis</span>
                </Link>
                {showPerformance && (
                  <Link className="home-quick-action" to="/performance">
                    <span className="home-quick-action-icon home-performance-icon">
                      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M3 3v18h18 M8 16v-4 M13 16V5 M18 16V9" />
                      </svg>
                    </span>
                    <span>Performance</span>
                  </Link>
                )}
                {showHighlights && (
                  <Link className="home-quick-action" to="/highlights">
                    <span className="home-quick-action-icon home-highlights-icon">
                      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" />
                        <polygon points="10 8 16 12 10 16 10 8" />
                      </svg>
                    </span>
                    <span>Highlights</span>
                  </Link>
                )}
              </div>
            </section>

            {/* See All opens the full history. */}
            <section aria-labelledby="home-recent-title">
              <div className="home-recent-heading">
                <h2 id="home-recent-title">Recent Matches</h2>
                <Link style={styles.seeAll} to="/predictions">See All</Link>
              </div>

              {recentMatchCards()}
            </section>
          </div>
        </div>
      </div>
    </div>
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
  // Match Card
  matchCard: {
    backgroundColor: AppColors.white,
    borderRadius: '20px',
    marginBottom: '16px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    overflow: 'hidden',
    cursor: 'pointer',
  },
  matchCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 16px 8px',
  },
  matchBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '12px',
  },
  matchBadgeText: {
    fontFamily: FontFamily,
    fontSize: '10px',
    fontWeight: 'bold',
    color: AppColors.primary,
  },
  matchDate: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: '#9e9e9e',
  },
  matchTeamsRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 20px 12px',
  },
  matchTeam: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '70px',
  },
  teamCircle: {
    width: '44px',
    height: '44px',
    backgroundColor: '#f5f5f5',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '6px',
  },
  matchTeamName: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '600',
    color: AppColors.textPrimary,
    textAlign: 'center',
  },
  matchScore: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  matchScoreNum: {
    fontFamily: FontFamily,
    fontSize: '28px',
    fontWeight: '800',
    color: AppColors.textPrimary,
  },
  matchScoreDash: {
    fontFamily: FontFamily,
    fontSize: '20px',
    color: '#bdbdbd',
  },
  statsChipsRow: {
    display: 'flex',
    gap: '8px',
    padding: '0 16px 12px',
    flexWrap: 'wrap',
  },
  statsChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    backgroundColor: `${AppColors.primary}0D`,
    borderRadius: '20px',
    border: `1px solid ${AppColors.primary}1A`,
  },
  statsChipText: {
    fontFamily: FontFamily,
    fontSize: '11px',
    fontWeight: '600',
    color: AppColors.primary,
  },
  eventTimeline: {
    padding: '0 16px 12px',
  },
  eventTimelineTitle: {
    fontFamily: FontFamily,
    fontSize: '10px',
    fontWeight: 'bold',
    letterSpacing: '1.5px',
    color: '#bdbdbd',
    marginBottom: '8px',
  },
  eventItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '10px',
    padding: '6px 0',
    borderBottom: '1px solid #f5f5f5',
  },
  eventContent: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
  },
  eventName: {
    fontFamily: FontFamily,
    fontSize: '13px',
    fontWeight: '600',
    color: AppColors.textPrimary,
  },
  eventDesc: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: '#9e9e9e',
    marginTop: '2px',
  },
  moreEvents: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: AppColors.primary,
    fontWeight: '600',
    marginTop: '6px',
    textAlign: 'center',
  },
};

const awayCircle = { ...styles.teamCircle, opacity: 0.5 };
const foulChip = { ...styles.statsChip, backgroundColor: '#FFF8E1', borderColor: '#FFC10733' };
const foulChipText = { ...styles.statsChipText, color: '#F57F17' };
const totalChip = { ...styles.statsChip, backgroundColor: '#f5f5f5', borderColor: '#e0e0e0' };
const totalChipText = { ...styles.statsChipText, color: '#757575' };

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
