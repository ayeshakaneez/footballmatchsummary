import { FouledPlayer } from './MatchEvents';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { getEventVideos, resolveVideoUrl } from '../services/api';
import {
  eventClipPath, eventsForTeam, getGoalAssister, getGoalBuildUp, getEventCaption,
  isEventVisible, isPass, visibleClips,
} from '../services/eventVisibility';
import { PassList, PassPair } from './PassDetails';

// Each reel plays its own clips. After the last clip it waits for Play.
function VideoReel({ videos, title, wide = false }) {
  const [index, setIndex] = useState(0);

  let cardClass = 'summary-highlight-card';
  if (wide) cardClass += ' match-reel';

  function playNext() {
    if (index + 1 < videos.length) setIndex(index + 1);
    else setIndex(0);
  }

  return (
    <figure className={cardClass}>
      <video key={videos[index]} src={videos[index]} aria-label={title}
        controls playsInline preload="metadata" autoPlay={index > 0} onEnded={playNext} />
      <figcaption>{title}</figcaption>
    </figure>
  );
}

export default function MatchHighlights({ match, team = '', sectionRef }) {
  const flags = useOutletContext() || {};
  const allEvents = (match.events || []).filter(isEventVisible);
  let events = eventsForTeam(allEvents, team);

  // Grouped passes already appear above the highlights. Never list them twice.
  if (flags.show_pass_count || flags.show_pass_details === false) {
    events = events.filter(event => !isPass(event));
  }

  // One clip can have several captions. Events without a video go at the bottom.
  const eventsWithoutClip = events.filter(event => !eventClipPath(event));
  let clips = visibleClips({ clips: match.clips, events }, resolveVideoUrl);
  let reelUrl = match.reel?.url || match.reelUrl;
  let teamVideos = [];
  if (team) {
    reelUrl = null;
    clips = clips.filter(clip => clip.events.length > 0);
    teamVideos = clips.map(clip => resolveVideoUrl(clip.url));
  }

  // All Teams can use a saved reel. One team uses only its own clips.
  function videosForType(type) {
    if (!team) return getEventVideos(events, type);

    const videos = [];
    for (const clip of clips) {
      for (const event of clip.events) {
        const eventType = event.eventType || event.event;
        if (eventType === type) {
          videos.push(resolveVideoUrl(clip.url));
          break; // Include a shared video once.
        }
      }
    }
    if (videos.length < 2) return []; // One clip already has a player below.
    return videos;
  }

  const showEventReels = match.separateGoalFoulReels ?? match.features?.separate_goal_foul_reels;
  let goalVideos = [];
  let foulVideos = [];
  if (showEventReels) {
    goalVideos = videosForType('goal');
    foulVideos = videosForType('foul');
  }

  // Both the video captions and the events without a video use this layout.
  function renderEvent(event, index) {
    const id = event.eventId ?? event.E_id ?? index;
    if (isPass(event) && flags.show_pass_details) {
      return (
        <div className="highlight-event" key={id}>
          <strong>Pass · {event.teamName || event.team_name || 'Team unconfirmed'}</strong>
          <PassPair event={event} match={match} />
        </div>
      );
    }

    const details = getEventCaption(event, match);
    const { label, player, team, description, fouledPlayer } = details;
    let assister = null;
    let passes = [];
    if (flags.show_assister_on_goal) assister = getGoalAssister(event, match);
    if (flags.show_goal_build_up) passes = getGoalBuildUp(event, match);

    // Edit the text under each highlight here.
    return (
      <div key={id} className="highlight-event">
        <p><strong className="highlight-event-type" data-type={label.toLowerCase()}>{label}</strong>
          {player && <> · {player}</>}{team && <> · {team}</>}
        </p>
        {assister && (
          <p className="highlight-event-description">Assisted by <strong>{assister}</strong></p>
        )}
        {passes.length > 0 && (
          <section style={styles.goalBuildUp}>
            <strong style={styles.buildUpTitle}>Goal build-up</strong>
            <PassList match={match} passes={passes} label="Passes leading to this goal" />
          </section>
        )}
        {description && <p className="highlight-event-description">{description}</p>}
        <FouledPlayer player={fouledPlayer} />
      </div>
    );
  }

  // Edit the order of the reels and individual highlights here.
  return (
    <section className="summary-highlights" ref={sectionRef}>
      <style>{highlightCss}</style>
      <h2>{team || 'Match'} highlights</h2>
      {!reelUrl && clips.length === 0 && <p>No highlights are available for {team || 'this match'}.</p>}
      <div className="summary-highlight-grid" key={team}>
        {reelUrl && <figure className="summary-highlight-card match-reel">
          <video aria-label="Match highlight reel" controls playsInline preload="metadata" src={resolveVideoUrl(reelUrl)} />
          <figcaption>Match highlight reel</figcaption>
        </figure>}
        {team && teamVideos.length > 1 && (
          <VideoReel videos={teamVideos} title={team + ' highlight reel'} wide />
        )}
        {goalVideos.length > 0 && <VideoReel videos={goalVideos} title="Goal highlights" />}
        {foulVideos.length > 0 && <VideoReel videos={foulVideos} title="Foul highlights" />}
        {clips.map((clip, index) => (
          <figure key={clip.url} className="summary-highlight-card">
            <video aria-label={'Highlight ' + (index + 1)} controls playsInline preload="metadata" src={resolveVideoUrl(clip.url)} />
            <figcaption>
              <strong>Highlight {index + 1}</strong>
              {clip.events.map(renderEvent)}
              {clip.events.length === 0 && <p className="highlight-event">{clip.event_types.join(' · ')}</p>}
            </figcaption>
          </figure>
        ))}
      </div>
      {eventsWithoutClip.length > 0 && <section className="events-without-clips">
        <h3>Events without a highlight</h3>
        {eventsWithoutClip.map(renderEvent)}
      </section>}
    </section>
  );
}

// #region Styles
const styles = {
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
};

const highlightCss = `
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
`;
// #endregion
