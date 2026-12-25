import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { deleteMatch } from '../services/api';
import {
  countGoalsAndFouls, getHistoryEvents, goalOrFoulDetails, isEventVisible, unassignedGoalNotice,
} from '../services/eventVisibility';
import { searchName } from '../services/performance';
import MatchEvents, { FouledPlayer } from './MatchEvents';

// One match per card. Edit the links in history-links below.
export default function MatchCard({ match, home, favoritesOnly, favorites, onDeleted, showEvents }) {
  const navigate = useNavigate();
  const flags = useOutletContext();
  const [deleting, setDeleting] = useState(false);
  let styles = historyStyles;
  if (home) styles = homeStyles;

  // One video sends its ID in state. A combined match uses its batch URL.
  let summaryPage = '/summary';
  let summaryData = { matchId: match.matchId, fromFavorites: favoritesOnly };
  if (match.batchId) {
    summaryPage = '/summary/batch/' + encodeURIComponent(match.batchId);
    summaryData = { fromFavorites: favoritesOnly };
  }
  let cardState = summaryData;
  if (home) {
    cardState = { matchId: match.matchId || match.M_id };
    if (match.batchId) cardState = null;
  }

  function openSummary() {
    navigate(summaryPage, { state: cardState });
  }

  function openHighlights() {
    // The receiving screen reads these IDs from location.state.
    const ids = { matchId: match.matchId, batchId: match.batchId };
    navigate('/highlights', { state: ids });
  }

  // Home uses the date from the card. History formats it for this computer.
  let date = 'Unknown date';
  if (home) date = match.matchDate || match.M_date || 'Recent';
  else if (match.matchDate) date = new Date(match.matchDate).toLocaleDateString();

  const firstTeam = match.teams?.[0]?.teamName || 'Team A';
  const secondTeam = match.teams?.[1]?.teamName || 'Team B';
  const title = firstTeam + ' vs ' + secondTeam;
  let deleteLabel = title;
  if (match.matchDate) deleteLabel += ' · ' + new Date(match.matchDate).toLocaleString();

  const saved = favorites.isFavorite(match);
  let favoriteLabel = 'Favorite';
  let favoriteHint = 'Add to Favorites';
  let starFill = 'none';
  if (saved) {
    favoriteLabel = 'Favorited';
    favoriteHint = 'Remove from Favorites';
    starFill = 'currentColor';
  }
  let pressed = saved;
  if (favoritesOnly) {
    favoriteLabel = 'Remove';
    pressed = undefined;
  }

  function toggleFavorite(event) {
    event.stopPropagation();
    if (favorites.status === 'signin') return navigate('/signin');
    if (favorites.status === 'error') return navigate('/favorites');

    // The Favorites page can only remove a star. Home and History can add one too.
    const addToFavorites = !favoritesOnly && !saved;
    favorites.setFavorite(match, addToFavorites);
  }

  async function handleDelete(event) {
    event.stopPropagation();
    if (deleting) return;

    let details = 'This permanently deletes the saved score and events for this match.';
    if (match.batchId) {
      details = 'This permanently deletes the saved results for all included clips in this match.';
    }
    if (!window.confirm('Delete ' + deleteLabel + '?\n\n' + details + ' Video files are kept.')) return;

    setDeleting(true);
    try {
      await deleteMatch(match);
      onDeleted(match);
    } catch (error) {
      window.alert('Could not delete this match. ' + error.message);
    } finally {
      setDeleting(false);
    }
  }

  let deleteText = 'Delete';
  if (deleting) deleteText = 'Deleting…';

  return (
    <div style={styles.card} onClick={openSummary}>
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
          {favorites.enabled && (
            <button type="button" className="favorite-match" onClick={toggleFavorite}
              disabled={favorites.saving || favorites.status === 'loading'}
              aria-label={favoriteLabel + ' ' + title}
              aria-pressed={pressed}
              title={favoriteHint}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
                fill={starFill} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                <path d="M12 2l3 6.6 7.3.9-5.4 5 1.4 7.2-6.3-3.6-6.3 3.6 1.4-7.2-5.4-5 7.3-.9z" />
              </svg>
              <span>{favoriteLabel}</span>
            </button>
          )}
          {flags.delete_match && !favoritesOnly && (
            <button type="button" className="delete-match" aria-label={'Delete ' + deleteLabel}
              disabled={deleting} onClick={handleDelete}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
              </svg>
              {deleteText}
            </button>
          )}
        </div>
      </div>

      <CardScore match={match} home={home} />
      {home && <HomePreview match={match} />}
      {!home && <HistoryPreview match={match} />}

      {/* Add a button beside Show events here. Clicks in this row stay on the card. */}
      <div className="history-links" onClick={event => event.stopPropagation()}>
        <Link to={summaryPage} state={summaryData}>View full summary</Link>
        {!home && (
          <>
            <Link to="/home">home </Link>
            <button type="button" onClick={openHighlights}>Show Highlights</button>
            {/* Exam example. Uncomment to open each team's record. */}
            {/* <PerformanceButton match={match} /> */}
          </>
        )}
        {showEvents && <MatchEvents match={match} />}
      </div>
    </div>
  );
}

// With a match, link to each team's full history. Without one, open Performance.
export function PerformanceButton({ match }) {
  const flags = useOutletContext();
  if (!match) {
    if (!flags.player_performance && !flags.team_performance) return null;
    return <Link className="history-performance" to="/performance">Performance</Link>;
  }

  if (!flags.team_performance) return null;
  const links = [];
  for (const team of match.teams || []) {
    const name = team.teamName || team.T_name;
    if (!name) continue;
    let id = team.teamId;
    if (id == null) id = searchName(name);
    const page = '/performance?team=&id=' + encodeURIComponent(id);
    links.push(
      <Link key={id} to={page} onClick={event => event.stopPropagation()}>
        {name} performance
      </Link>
    );
  }
  return links;
}

// Home and History use the same score. Only the size and location line differ.
export function CardScore({ match, home = false }) {
  let styles = historyStyles;
  let size = 28;
  let awayStyle = awayLogo;
  if (home) {
    styles = homeStyles;
    size = 20;
    awayStyle = awayCircle;
  }

  function teamBadge(index) {
    const team = match.teams?.[index];
    let name = team?.teamName;
    if (home && !name) name = team?.T_name;
    let logo = styles.teamLogo;
    let color = AppColors.primary;
    if (index === 0) {
      if (!name) name = 'Team A';
    } else {
      if (!name) name = 'Team B';
      logo = awayStyle;
      color = '#9e9e9e';
    }

    return (
      <div style={styles.teamInfo}>
        <div style={logo}>
          <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
          </svg>
        </div>
        {home && <span style={styles.teamName}>{name}</span>}
        {!home && <p style={styles.teamName}>{name}</p>}
      </div>
    );
  }

  const notice = unassignedGoalNotice(match);
  let score = <span style={noticeStyle}>{notice}</span>;
  if (!notice) {
    score = (
      <>
        <span style={styles.scoreNumber}>{match.play?.[0]?.score ?? 0}</span>
        <span style={styles.scoreDash}>–</span>
        <span style={styles.scoreNumber}>{match.play?.[1]?.score ?? 0}</span>
      </>
    );
  }

  let middle = <div style={styles.scoreBox}>{score}</div>;
  if (!home) {
    let location = match.location || '';
    if (location === 'Uploaded videos') location = 'Uploaded video';
    middle = (
      <div style={styles.scoreSection}>
        <div style={styles.scoreBox}>{score}</div>
        <span style={styles.matchLocation}>{location}</span>
      </div>
    );
  }

  return (
    <div style={styles.teamsRow}>
      {teamBadge(0)}
      {middle}
      {teamBadge(1)}
    </div>
  );
}

function eventCountText(count, label) {
  if (count === 1) return '1 ' + label;
  return count + ' ' + label + 's';
}

function HistoryPreview({ match }) {
  const styles = historyStyles;
  const groups = getHistoryEvents(match);
  const goalText = eventCountText(groups.Goals.length, 'goal');
  const foulText = eventCountText(groups.Fouls.length, 'foul');

  return (
    <div style={styles.eventsRow}>
      <div style={styles.eventChip}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={AppColors.primary} strokeWidth="2">
          <circle cx="12" cy="12" r="10"></circle>
          <polygon points="10 8 16 12 10 16 10 8"></polygon>
        </svg>
        <span style={styles.eventChipText}>{match.eventCount || 0} events detected</span>
      </div>
      <span style={styles.eventChipText}>{goalText} · {foulText}</span>
    </div>
  );
}

function HomePreview({ match }) {
  const styles = homeStyles;
  const eventsPerCard = 4;
  const events = (match.events || []).filter(isEventVisible);
  if (events.length === 0) return null;
  const previewEvents = events.slice(0, eventsPerCard);
  const remainingEvents = events.length - previewEvents.length;
  const { goalCount, foulCount } = countGoalsAndFouls(events);

  // One line under EVENTS on a recent match card.
  function renderEvent(event, index) {
    const eventType = event.eventType || event.Event_type || event.event || event.type || '';
    const details = goalOrFoulDetails(event, match.occurBy);
    const fouledPlayer = details?.fouledPlayer;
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
          <FouledPlayer player={fouledPlayer} />
        </div>
      </div>
    );
  }

  return (
    <>
      <div style={styles.statsChipsRow}>
        {goalCount > 0 && (
          <div style={styles.statsChip}>
            <span style={styles.statsChipText}>{eventCountText(goalCount, 'Goal')}</span>
          </div>
        )}
        {foulCount > 0 && (
          <div style={foulChip}>
            <span style={foulChipText}>{eventCountText(foulCount, 'Foul')}</span>
          </div>
        )}
        <div style={totalChip}>
          <span style={totalChipText}>{events.length} Total</span>
        </div>
      </div>
      <div style={styles.eventTimeline}>
        <p style={styles.eventTimelineTitle}>EVENTS</p>
        {previewEvents.map(renderEvent)}
        {remainingEvents > 0 && (
          <p style={styles.moreEvents}>+{remainingEvents} more events</p>
        )}
      </div>
    </>
  );
}

// #region Styles
const historyStyles = {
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
    padding: '16px clamp(12px, 4vw, 20px) 8px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aiBadge: {
    display: 'inline-flex',
    flexShrink: 0,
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
    maxWidth: '100%',
    overflowWrap: 'anywhere',
    fontFamily: FontFamily,
    fontSize: '13px',
    fontWeight: '600',
    color: AppColors.textPrimary,
    textAlign: 'center',
    margin: 0,
  },
  scoreSection: {
    minWidth: 0,
    textAlign: 'center',
    overflowWrap: 'anywhere',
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
    flexWrap: 'wrap',
    gap: '6px',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px clamp(12px, 4vw, 20px) 16px',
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
};
const awayLogo = { ...historyStyles.teamLogo, opacity: 0.6 };

const homeStyles = {
  card: {
    backgroundColor: AppColors.white,
    borderRadius: '20px',
    marginBottom: '16px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    overflow: 'hidden',
    cursor: 'pointer',
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px clamp(10px, 3vw, 16px) 8px',
  },
  aiBadge: historyStyles.aiBadge,
  aiBadgeText: {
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
  teamsRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 20px 12px',
  },
  teamInfo: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    width: '70px',
  },
  teamLogo: {
    width: '44px',
    height: '44px',
    backgroundColor: '#f5f5f5',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '6px',
  },
  teamName: {
    maxWidth: '100%',
    overflowWrap: 'anywhere',
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '600',
    color: AppColors.textPrimary,
    textAlign: 'center',
  },
  scoreBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  scoreNumber: {
    fontFamily: FontFamily,
    fontSize: '28px',
    fontWeight: '800',
    color: AppColors.textPrimary,
  },
  scoreDash: {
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

const awayCircle = { ...homeStyles.teamLogo, opacity: 0.5 };
const foulChip = { ...homeStyles.statsChip, backgroundColor: '#FFF8E1', borderColor: '#FFC10733' };
const foulChipText = { ...homeStyles.statsChipText, color: '#F57F17' };
const totalChip = { ...homeStyles.statsChip, backgroundColor: '#f5f5f5', borderColor: '#e0e0e0' };
const totalChipText = { ...homeStyles.statsChipText, color: '#757575' };

// Shared styles. App.jsx loads the CSS once for all screens.
const noticeStyle = { fontSize: 14, textAlign: 'center', fontWeight: 600 };

export const matchCardCss = `
.match-card-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap-reverse;
  gap: 4px 12px;
  min-width: 0;
  margin-left: 8px;
}
.match-card-actions > span { overflow-wrap: anywhere; text-align: right; }
.favorite-match, .delete-match {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 11px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}
.favorite-match { background: #fff8e5; color: #875000; }
.favorite-match[aria-pressed="true"] { background: #ffedb0; color: #704000; }
.favorite-match:hover { background: #ffe7a0; }
.favorite-match svg { color: #a96700; }
.favorite-match:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }

@media (max-width: 480px) {
  .match-card-actions { column-gap: 6px; }
  .match-card-actions > span { flex-basis: 100%; }
  .match-card-actions button { min-height: 40px; }
  .history-links > a[href="/home"] { text-transform: capitalize; }
  .favorite-match[aria-pressed] { padding: 9px; min-width: 40px; justify-content: center; }
  .favorite-match[aria-pressed] span { display: none; }
}
.delete-match { background: #fff1f1; color: #a32323; }
.delete-match:hover { background: #ffdfdf; }
.delete-match:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
.delete-match:disabled { cursor: wait; opacity: 0.7; }

.history-links {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 12px 16px;
  border-top: 1px solid #edf1ed;
}
.history-links a {
  color: #17612c;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
}
.history-links a:hover { text-decoration: underline; }

/* Keep the buttons in pairs and let opened events use the full row. */
@media (max-width: 520px) {
  .history-links {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    padding: 12px;
  }
  .history-links > a, .history-links > button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    text-align: center;
    font-size: 13px;
    font-weight: 600;
    border-radius: 12px;
    padding: 6px;
  }
  .history-links > a, .history-links > button:not(.history-toggle) {
    background: #edf5ef;
    color: #17612c;
  }
  .history-links > :last-child:nth-child(odd), .history-events { grid-column: 1 / -1; }
}

`;
// #endregion
