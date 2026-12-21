import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteMatch, resolveVideoUrl } from '../services/api';
import { goalOrFoulDetails } from '../services/eventVisibility';

function matchTitle(match) {
  const home = match.teams?.[0]?.teamName || 'Team A';
  const away = match.teams?.[1]?.teamName || 'Team B';
  return home + ' vs ' + away;
}

// The same buttons appear on Home, History and Favorites.
export function MatchActions({ match, favorites, favoritesOnly = false, allowDelete, onDeleted }) {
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
export function DeleteMatchButton({ match, onDeleted }) {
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

// The bottom of each card opens the summary or expands the event videos.
export function MatchHistoryLinks({ match, showEventsButton = false, fromFavorites = false }) {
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

  // Keep clicks on the buttons and videos inside this match card.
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
export function ClipScore({ notice, children }) {
  if (!notice) return children;
  return <span style={{ fontSize: 14, textAlign: 'center', fontWeight: 600 }}>{notice}</span>;
}

export function FouledPlayer({ player }) {
  if (!player) return null;

  return (
    <span className="fouled-player">
      <span className="fouled-player-verb">Fouled</span>{' '}
      <strong>{player.label}</strong>
      {player.team && <span className="fouled-player-team"> · {player.team}</span>}
    </span>
  );
}
