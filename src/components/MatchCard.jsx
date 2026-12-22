import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteMatch, resolveVideoUrl } from '../services/api';
import { goalOrFoulDetails } from '../services/eventVisibility';

// 1. Logic shared by the buttons
function matchTitle(match) {
  const home = match.teams?.[0]?.teamName || 'Team A';
  const away = match.teams?.[1]?.teamName || 'Team B';
  return home + ' vs ' + away;
}

// A star changes Favorites. Delete changes History.
function FavoriteButton({ match, favorites, removeOnly = false }) {
  const navigate = useNavigate();
  const saved = favorites.isFavorite(match);
  let label = 'Favorite';
  if (saved) label = 'Favorited';
  if (removeOnly) label = 'Remove';

  function toggleFavorite(event) {
    event.stopPropagation();
    if (favorites.status === 'signin') return navigate('/signin');
    if (favorites.status === 'error') return navigate('/favorites');
    // A card in Favorites can only be removed. In History the star works both ways.
    const addToFavorites = !removeOnly && !saved;
    favorites.setFavorite(match, addToFavorites);
  }

  // 2. Screen (JSX) for the Favorite button
  return (
    <button type="button" className="favorite-match" onClick={toggleFavorite}
      disabled={favorites.saving || favorites.status === 'loading'}
      aria-label={label + ' ' + matchTitle(match)}
      aria-pressed={removeOnly ? undefined : saved}
      title={saved ? 'Remove from Favorites' : 'Add to Favorites'}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
        fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M12 2l3 6.6 7.3.9-5.4 5 1.4 7.2-6.3-3.6-6.3 3.6 1.4-7.2-5.4-5 7.3-.9z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

// Delete permanently removes the selected match after confirmation.
function DeleteMatchButton({ match, onDeleted }) {
  // 1. Logic for the Delete button
  const [deleting, setDeleting] = useState(false);
  let label = matchTitle(match);
  if (match.matchDate) label += ' · ' + new Date(match.matchDate).toLocaleString();

  async function handleDelete(event) {
    // This button is inside a clickable match card.
    event.stopPropagation();
    if (deleting) return;

    let details = 'This permanently deletes the saved score and events for this match.';
    if (match.batchId) {
      details = 'This permanently deletes the saved results for all included clips in this match.';
    }
    if (!window.confirm('Delete ' + label + '?\n\n' + details + ' Video files are kept.')) return;

    setDeleting(true);
    try {
      await deleteMatch(match);
      onDeleted(match);
    } catch (error) {
      window.alert('Could not delete this match. ' + error.message);
      setDeleting(false);
    }
  }

  // 2. Screen (JSX) for the Delete button
  return (
    <button type="button" className="delete-match" aria-label={'Delete ' + label}
      disabled={deleting} onClick={handleDelete}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
      </svg>
      {deleting ? 'Deleting…' : 'Delete'}
    </button>
  );
}

// The same buttons appear on Home, History and Favorites.
function MatchActions({ match, favorites, favoritesOnly = false, allowDelete, onDeleted }) {
  return (
    <>
      {favorites.enabled && (
        <FavoriteButton match={match} favorites={favorites} removeOnly={favoritesOnly} />
      )}
      {allowDelete && !favoritesOnly && (
        <DeleteMatchButton match={match} onDeleted={onDeleted} />
      )}
    </>
  );
}

// The bottom of each card opens the summary or expands the event videos.
function MatchHistoryLinks({ match, showEventsButton = false, fromFavorites = false }) {
  // 1. Logic for opening a single match or a batch
  const [showEvents, setShowEvents] = useState(false);
  let page = '/summary';
  let state = { matchId: match.matchId, fromFavorites };
  if (match.batchId) {
    page = '/summary/batch/' + encodeURIComponent(match.batchId);
    state = { fromFavorites };
  }

  function toggleEvents() {
    setShowEvents(!showEvents);
  }

  // 2. Screen (JSX) for the links below the score
  return (
    <div className="history-links" onClick={event => event.stopPropagation()}>
      <Link to={page} state={state}>View full summary</Link>
      {showEventsButton && (
        <button type="button" className="history-toggle" aria-expanded={showEvents}
          onClick={toggleEvents}>
          {showEvents ? 'Hide events' : 'Show events'}
        </button>
      )}
      {showEventsButton && showEvents && <MatchEvents match={match} />}
    </div>
  );
}

function MatchEvents({ match }) {
  // 1. Logic for All, Goals and Fouls
  const [selected, setSelected] = useState('All');

  // Edit here to change which events the three History buttons show.
  const groups = { All: [], Goals: [], Fouls: [] };
  for (const event of match.events || []) {
    if (event.eventType === 'goal') groups.Goals.push(event);
    else if (event.eventType === 'foul') groups.Fouls.push(event);
    else continue;
    groups.All.push(event);
  }

  // Clicking Goals sets selected to 'Goals', so results becomes groups.Goals.
  const results = groups[selected];

  // 2. Screen (JSX) for the filters and the event list
  function filterButton(name) {
    return (
      <button type="button" aria-pressed={selected === name} onClick={() => setSelected(name)}>
        {name} ({groups[name].length})
      </button>
    );
  }

  return (
    <section className="history-events" aria-label="Match events">
      <div className="history-filters" role="group" aria-label="Filter events">
        {filterButton('All')}
        {filterButton('Goals')}
        {filterButton('Fouls')}
      </div>

      {results.length === 0 && (
        <p role="status">No {selected === 'All' ? 'events' : selected.toLowerCase()} recorded for this match.</p>
      )}
      <div className="history-event-list">
        {results.map(event => (
          <EventCard key={event.eventId} event={event} players={match.occurBy || []} />
        ))}
      </div>
    </section>
  );
}

function EventCard({ event, players }) {
  const [videoFailed, setVideoFailed] = useState(false);
  const details = goalOrFoulDetails(event, players);
  const video = resolveVideoUrl(event.clipFileLocation);

  return (
    <article className="history-event">
      <header>
        <strong>{details.label}</strong>
        {event.timeSec != null && <span>{event.timeSec}s</span>}
      </header>
      <p>{details.player}</p>
      <p className="history-event-team">{details.team}</p>
      <FouledPlayer player={details.fouledPlayer} />
      {video && !videoFailed ? (
        <video controls playsInline preload="metadata" aria-label={details.label + ' highlight'}
          src={video} onError={() => setVideoFailed(true)} />
      ) : <p>Video unavailable for this event.</p>}
    </article>
  );
}

// Reused by the summary, highlights and Home.
function ClipScore({ notice, children }) {
  if (!notice) return children;
  return <span style={noticeStyle}>{notice}</span>;
}

function FouledPlayer({ player }) {
  if (!player) return null;

  return (
    <span className="fouled-player">
      <span className="fouled-player-verb">Fouled</span>{' '}
      <strong>{player.label}</strong>
      {player.team && <span className="fouled-player-team"> · {player.team}</span>}
    </span>
  );
}

// App loads these rules once so every match card uses the same design.
function MatchCardStyles() {
  return <style>{matchCardCss}</style>;
}

// 3. Styles
// #region Styles
const noticeStyle = { fontSize: 14, textAlign: 'center', fontWeight: 600 };

const matchCardCss = `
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
  .favorite-match[aria-pressed] { padding: 9px; }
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

.history-toggle,
.history-filters button {
  padding: 10px 16px;
  border-radius: 24px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  background: #edf5ef;
}

.history-toggle,
.history-filters button[aria-pressed="true"] {
  background: var(--primary);
}

.history-events {
  flex-basis: 100%;
  min-width: 0;
  cursor: default;
  padding-bottom: 8px;
}

.history-filters {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 0 16px;
}

.history-events [role="status"] {
  color: #526056;
  text-align: center;
  font-size: 14px;
  padding: 12px;
}

.history-event-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
  gap: 16px;
  max-width: 1080px;
  margin: auto;
  align-items: start;
}

.history-event {
  border: 1px solid #e0e8e1;
  border-radius: 14px;
  padding: 14px;
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.history-event header {
  display: flex;
  justify-content: space-between;
  color: #17612c;
  margin-bottom: 4px;
}

.history-event-team { color: #526056; }

.history-event video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  margin-top: 12px;
  border-radius: 10px;
  background: #102213;
}

@media (max-width: 520px) {
  .history-filters { display: grid; grid-template-columns: 1fr 1fr; }
  .history-filters button { padding-inline: 6px; }
}

.fouled-player {
  display: block;
  width: fit-content;
  max-width: 100%;
  margin-top: 8px;
  padding: 5px 10px;
  border: 1px solid #f2dfad;
  border-radius: 8px;
  background-color: #fff7e6;
  color: #332718;
  font-size: 0.8125rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.fouled-player-verb { color: #89510c; font-weight: 700; }
.fouled-player-team { color: #665238; }
`;
// #endregion

export { MatchActions, DeleteMatchButton, MatchHistoryLinks, ClipScore, FouledPlayer, MatchCardStyles };
