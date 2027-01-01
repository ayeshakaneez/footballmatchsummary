import { useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';

function clock(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

// Only highlight playback changes. Uploaded files keep their original audio.
export default function HighlightVideo(props) {
  const flags = useOutletContext();
  const video = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  if (flags?.mute_highlights === false) return <video {...props} controls />;

  function togglePlay() {
    if (video.current.paused) video.current.play().catch(() => setPlaying(false));
    else video.current.pause();
  }

  function toggleFullscreen() {
    const player = video.current.parentElement;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (player.requestFullscreen) player.requestFullscreen();
    else video.current.webkitEnterFullscreen?.();
  }

  function keepSilent(event) {
    if (!event.currentTarget.muted) event.currentTarget.muted = true;
  }

  // Use our own controls so the browser cannot add a volume button.
  return (
    <div className="silent-highlight" onClick={event => event.stopPropagation()}>
      <video {...props} ref={video} controls={false} muted playsInline
        onVolumeChange={keepSilent} onClick={togglePlay}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onLoadedMetadata={event => setDuration(event.currentTarget.duration)}
        onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />
      <div className="silent-controls">
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3l15 9-15 9z'} />
          </svg>
        </button>
        <span>{clock(time)} / {clock(duration)}</span>
        <input type="range" aria-label="Seek highlight" min="0" max={duration} step="0.1"
          value={time} disabled={!duration}
          onChange={event => { video.current.currentTime = Number(event.target.value); }} />
        <button type="button" aria-label="Toggle fullscreen" onClick={toggleFullscreen}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 3h7v2H5v5H3zm11 0h7v7h-2V5h-5zM3 14h2v5h5v2H3zm16 0h2v7h-7v-2h5z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
