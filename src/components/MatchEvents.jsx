import HighlightVideo from './HighlightVideo';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { resolveVideoUrl } from '../services/api';
import { getHistoryEvents, goalOrFoulDetails } from '../services/eventVisibility';

// Each card has its own filter. The events came with the match.
export default function MatchEvents({ match }) {
  const flags = useOutletContext();
  const [selected, setSelected] = useState('');
  const [failedVideos, setFailedVideos] = useState([]);

  if (!flags.show_history_events) return null;

  if (!selected) {
    return (
      <button type="button" className="history-toggle" aria-expanded={false}
        onClick={() => setSelected('All')}>
        Show events
      </button>
    );
  }

  // The three lists share the same event objects. Only the selected list is shown.
  const groups = getHistoryEvents(match);
  const results = groups[selected];
  let eventName = selected.toLowerCase();
  if (selected === 'All') eventName = 'events';

  function changeFilter(filter) {
    setSelected(filter);
    // Retry a missing clip after it has been hidden and reopened.
    const visible = groups[filter] || [];
    setFailedVideos(current => current.filter(event => visible.includes(event)));
  }

  function renderEvent(event) {
    const details = goalOrFoulDetails(event, match.occurBy || []);
    const fouledPlayer = details.fouledPlayer;
    const video = resolveVideoUrl(event.clipFileLocation);
    let videoPlayer = <p>Video unavailable for this event.</p>;
    if (video && !failedVideos.includes(event)) {
      videoPlayer = (
        <HighlightVideo controls playsInline preload="metadata" aria-label={details.label + ' highlight'}
          src={video} onError={() => setFailedVideos(current => [...current, event])} />
      );
    }

    return (
      <article key={event.eventId} className="history-event">
        <header>
          <strong>{details.label}</strong>
          {event.timeSec != null && <span>{event.timeSec}s</span>}
        </header>
        <p>{details.player}</p>
        <p className="history-event-team">{details.team}</p>
        <FouledPlayer player={fouledPlayer} />
        {videoPlayer}
      </article>
    );
  }

  return (
    <>
      <button type="button" className="history-toggle" aria-expanded={true}
        onClick={() => changeFilter('')}>
        Hide events
      </button>
      <section className="history-events" aria-label="Match events">
        <div className="history-filters" role="group" aria-label="Filter events">
          {['All', 'Goals', 'Fouls'].map(filter => (
            <button key={filter} type="button" aria-pressed={selected === filter}
              onClick={() => changeFilter(filter)}>
              {filter} ({groups[filter].length})
            </button>
          ))}
        </div>
        {results.length === 0 && <p role="status">No {eventName} recorded for this match.</p>}
        <div className="history-event-list">
          {results.map(renderEvent)}
        </div>
      </section>
    </>
  );
}

// Home, match cards and the detail page use the same foul label.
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

// #region Styles
export const matchEventsCss = `.history-toggle,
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
  min-width: 0;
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
  object-fit: contain;
  margin-top: 12px;
  border-radius: 10px;
  background: #102213;
}

@media (max-width: 520px) {
  .history-filters { gap: 6px; }
  .history-filters button {
    flex: 1;
    min-height: 44px;
    padding: 8px 4px;
    font-size: 13px;
  }
  .history-event-list { gap: 12px; }
  .history-event { padding: 12px; }
  .history-event video { margin-top: 10px; }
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
