import HighlightVideo from './HighlightVideo';
import { FouledPlayer } from './MatchEvents';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { getEventVideos, resolveVideoUrl } from '../services/api';
import {
  isConfirmedTeam, eventTeam, countShotsByTeam, getTeamNames, eventClipPath, eventType, eventsForTeam, getGoalAssister, getGoalBuildUp, getEventCaption,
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
      <HighlightVideo key={videos[index]} src={videos[index]} aria-label={title}
        controls playsInline preload="metadata" autoPlay={index > 0} onEnded={playNext} />
      <figcaption>{title}</figcaption>
    </figure>
  );
}

export default function MatchHighlights({ match, teamNames = getTeamNames(match), team = '', eventFilter = '', sectionRef }) {
  const flags = useOutletContext() || {};
  const allEvents = (match.events || []).filter(isEventVisible);
  let events = eventsForTeam(allEvents, team, eventFilter);

  // Show totals below the videos in All Events, even when shot captions are hidden.
  let shotTotals = [];
  if (flags.show_shot_attempts !== false && !eventFilter) {
    shotTotals = countShotsByTeam(allEvents, teamNames);
    if (!flags.show_unconfirmed_teams) shotTotals = shotTotals.filter(row => isConfirmedTeam(row.team));
    if (team) shotTotals = shotTotals.filter(row => row.team === team);
  }

  // Grouped passes already appear above the highlights. Never list them twice.
  if (flags.show_pass_count || flags.show_pass_details === false) {
    events = events.filter(event => !isPass(event));
  }

  // Filter the text only. Keep all videos and the original events for goal build-up.
  function typeOf(item) {
    const type = typeof item === 'string' ? item : eventType(item);
    return type.trim().toLowerCase();
  }

  function isGoalOrFoul(item) {
    return ['goal', 'foul'].includes(typeOf(item));
  }

  const shortShots = flags.summary_shot_caption !== false;
  function isShot(item) {
    return ['shot', 'shot_on_target'].includes(typeOf(item));
  }

  function showCaption(event) {
    if (isPass(event) && !flags.show_unconfirmed_teams && !isConfirmedTeam(eventTeam(event))) return false;
    if (shortShots && isShot(event)) return false;
    return flags.summary_goal_foul_captions === false || isGoalOrFoul(event);
  }

  // Check the whole video before a team filter hides any of its events.
  const goalFoulVideos = new Set();
  for (const event of allEvents) {
    if (isGoalOrFoul(event) && eventClipPath(event)) {
      goalFoulVideos.add(resolveVideoUrl(eventClipPath(event)));
    }
  }

  // One clip can have several captions. Events without a video go at the bottom.
  const eventsWithoutClip = events.filter(event => !eventClipPath(event) && showCaption(event));
  let clips = visibleClips({ clips: match.clips, events }, resolveVideoUrl);
  let reelUrl = match.reel?.url || match.reelUrl;
  let teamVideos = [];
  // The full reel contains both types. Keep only matching clips and captions.
  if (team || eventFilter) {
    reelUrl = null;
    clips = clips.filter(clip => {
      if (clip.events.length) return true;
      // A live clip may only have event types and no known team.
      return !team && clip.event_types?.includes(eventFilter);
    });
  }
  if (team && !eventFilter) {
    teamVideos = clips.map(clip => resolveVideoUrl(clip.url));
  }

  // All Teams can use a saved reel. One team uses only its own clips.
  function videosForType(type) {
    if (!team) return getEventVideos(events, type);

    const videos = [];
    for (const clip of clips) {
      for (const event of clip.events) {
        const typeName = eventType(event);
        if (typeName === type) {
          videos.push(resolveVideoUrl(clip.url));
          break; // Include a shared video once.
        }
      }
    }
    if (videos.length < 2) return []; // One clip already has a player below.
    return videos;
  }

  // Some live clips only have type labels, without full event details.
  function clipCaption(clip) {
    const types = clip.event_types || [];
    const hasGoalOrFoul = types.some(isGoalOrFoul) || goalFoulVideos.has(resolveVideoUrl(clip.url));
    const shot = clip.events.find(isShot);
    if (shortShots && !hasGoalOrFoul && !eventFilter && (shot || types.some(isShot))) {
      const details = shot ? getEventCaption(shot, match) : {};
      const fallback = ['Shot', details.player, details.team].filter(Boolean).join(' · ');
      const text = details.description || fallback;
      return <p className="highlight-event shot-caption" title={text}>{text}</p>;
    }

    const captions = clip.events.filter(showCaption);
    if (captions.length > 0) return captions.map(renderEvent);
    if (team || (clip.events.length && !shortShots)) return null;
    const labels = eventFilter || types.filter(showCaption).join(' · ');
    if (!labels) return null;
    return <p className="highlight-event">{labels}</p>;
  }

  const showEventReels = match.separateGoalFoulReels ?? match.features?.separate_goal_foul_reels;
  let goalVideos = [];
  let foulVideos = [];
  if (showEventReels && eventFilter !== 'foul') goalVideos = videosForType('goal');
  if (showEventReels && eventFilter !== 'goal') foulVideos = videosForType('foul');

  // Both the video captions and the events without a video use this layout.
  function renderEvent(event, index) {
    const id = event.eventId ?? event.E_id ?? index;
    if (isPass(event) && flags.show_pass_details) {
      return (
        <div className="highlight-event" key={id}>
          <strong>Pass · {eventTeam(event) || 'Team unconfirmed'}</strong>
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
      <div className="summary-highlight-grid" key={team + ':' + eventFilter}>
        {reelUrl && <figure className="summary-highlight-card match-reel">
          <HighlightVideo aria-label="Match highlight reel" controls playsInline preload="metadata" src={resolveVideoUrl(reelUrl)} />
          <figcaption>Match highlight reel</figcaption>
        </figure>}
        {team && teamVideos.length > 1 && (
          <VideoReel videos={teamVideos} title={team + ' highlight reel'} wide />
        )}
        {goalVideos.length > 0 && <VideoReel videos={goalVideos} title="Goal highlights" />}
        {foulVideos.length > 0 && <VideoReel videos={foulVideos} title="Foul highlights" />}
        {clips.map((clip, index) => (
          <figure key={clip.url} className="summary-highlight-card">
            <HighlightVideo aria-label={'Highlight ' + (index + 1)} controls playsInline preload="metadata" src={resolveVideoUrl(clip.url)} />
            <figcaption>
              <strong>Highlight {index + 1}</strong>
              {clipCaption(clip)}
            </figcaption>
          </figure>
        ))}
      </div>
      {shotTotals.length > 0 && (
        <section className="shot-totals">
          <h3>Shot attempts by team</h3>
          {shotTotals.map(row => (
            <p key={row.team}><span>{row.team}</span><strong>{row.count}</strong></p>
          ))}
        </section>
      )}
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
.shot-caption { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.highlight-event-type { color: #44564b; text-transform: capitalize; }
.highlight-event-type[data-type="goal"] { color: #167532; }
.highlight-event-description { color: #526056; }
.shot-totals { max-width: 840px; margin: 24px auto 0; padding: 18px; background: white; border: 1px solid #e0e8e1; border-radius: 14px; }
.shot-totals h3 { margin: 0 0 12px; font-size: 17px; }
.shot-totals p { display: flex; justify-content: space-between; gap: 12px; margin: 0; padding: 10px 0; border-top: 1px solid #e0e8e1; }
.shot-totals strong { color: #167532; }
.events-without-clips { margin-top: 24px; }
`;
// #endregion
