// Presentation only: API responses and database records retain every event.
export function isEventVisible(event) {
  const type = typeof event === 'string' ? event
    : event.eventType || event.Event_type || event.event || event.type || '';
  // Show every backend event; feature switches control the analysis itself.
  return Boolean(type.trim());
}

export function visibleClips(data) {
  const events = data.events || [];
  const visibleUrls = new Set(events.filter(isEventVisible).map(event =>
    event.clip_url || event.clipFileLocation || event.video_path || event.VideoPath
  ).filter(Boolean));
  const clips = data.clips || [...visibleUrls].map(url => ({ url }));
  // A goal and shot can share a clip. Keep that clip for the visible goal.
  return [...new Map(clips.filter(clip => clip.url && (
    clip.event_types?.some(isEventVisible) || visibleUrls.has(clip.url)
  )).map(clip => [clip.url, clip])).values()];
}

// Live jobs use score_sheet. Saved matches store the two team scores in play.
export function unassignedGoalNotice(match) {
  const goals = (match?.events || []).filter(e =>
    (e.eventType || e.Event_type || e.event || e.type || '').toLowerCase() === 'goal'
  ).length;
  const scores = match?.score_sheet ?? match?.play ?? [];
  const assigned = scores.reduce((total, row) => total + Number(row.score || 0), 0);
  if (goals <= assigned) return '';
  const total = goals === 1 ? '1 goal' : `${goals} goals`;
  return assigned ? `${total} · ${goals - assigned} unassigned` : `${total} · team unconfirmed`;
}
