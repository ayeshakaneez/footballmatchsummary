import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { generatePlayerSummary } from '../services/api';

function timeLabel(seconds) {
  if (seconds > 0 && seconds < 0.01) return '<0.01 seconds';
  const value = Number(seconds.toFixed(2));
  return value === 1 ? '1 second' : value + ' seconds';
}

function playerLabel(player) {
  return ('#' + player.number + ' ' + player.name).trim();
}

// Each team keeps its own selected player and written summary.
function TeamPossession({ side, flags, matchId, batchId }) {
  const [selected, setSelected] = useState(0);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const players = side.players.filter(player => player.seconds > 0);
  const player = players[selected];
  const leaders = players.filter(row => Math.abs(row.seconds - players[0].seconds) < 0.000001);

  // Hiding seconds always leaves a percentage visible.
  const showSeconds = flags.show_possession_seconds;
  const showPercentage = !showSeconds || flags.player_possession_percentage;

  // Use this team's total, including time held by unidentified players.
  function playerTime(seconds) {
    const time = timeLabel(seconds);
    if (!showPercentage) return time;
    if (!side.seconds) return showSeconds ? time : '0%';

    const percentage = (seconds / side.seconds) * 100;
    const share = Number(percentage.toFixed(1)) + '%';
    if (!showSeconds) return share;
    return time + ' (' + share + ')';
  }

  async function writeSummary() {
    setError('');
    setBusy(true);
    try {
      const result = await generatePlayerSummary(matchId, batchId, side.team, player);
      setSummary(result.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function choosePlayer(event) {
    setSelected(Number(event.target.value));
    setSummary('');
    setError('');
  }

  return (
    <article style={styles.card}>
      <div style={styles.row}>
        <h3 style={styles.name}>{side.team}</h3>
        {flags.team_possession && <strong style={styles.percent}>{side.percent}%</strong>}
      </div>
      {flags.team_possession && (
        <>
          <div style={styles.track}><div style={{ ...styles.bar, width: side.percent + '%' }} /></div>
          {showSeconds && <p style={styles.note}>{timeLabel(side.seconds)} of tracked control</p>}
        </>
      )}
      {showPercentage && side.seconds > 0 && (flags.player_possession || flags.most_possession) && (
        <p style={styles.note}>Player percentages are based on this team&rsquo;s possession time.</p>
      )}
      {flags.most_possession && (
        <div style={styles.leader}>
          <strong>Most possession{side.unidentified > 0.000001 && leaders.length > 0 ? ' among identified players' : ''}</strong>
          {leaders.map(row => (
            <div key={playerLabel(row)}>{playerLabel(row)} — {side.team} — {playerTime(row.seconds)}</div>
          ))}
          {!leaders.length && <div>No identified player for this team.</div>}
          {side.longestTrack > (leaders[0]?.seconds || 0) && (
            <p style={styles.note}>An unidentified player was tracked for {playerTime(side.longestTrack)}. The overall leader is uncertain.</p>
          )}
        </div>
      )}
      {flags.player_possession && (
        <div style={styles.block}>
          <strong>Individual possession</strong>
          {players.map(row => (
            <div key={playerLabel(row)} style={styles.person}>
              <span>{playerLabel(row)}</span><b>{playerTime(row.seconds)}</b>
            </div>
          ))}
          {side.unidentified > 0.000001 && (
            <div style={styles.person}><span>Unidentified players</span><span>{playerTime(side.unidentified)}</span></div>
          )}
          {!side.seconds && <p style={styles.note}>No clear ball control recorded.</p>}
        </div>
      )}
      {flags.written_player_summary && player && (
        <div style={styles.block}>
          <label style={styles.label}>
            Written player summary
            <select style={styles.select} value={selected} disabled={busy} onChange={choosePlayer}
              aria-label={'Player summary for ' + side.team}>
              {players.map((row, index) => (
                <option key={playerLabel(row)} value={index}>{playerLabel(row)}</option>
              ))}
            </select>
          </label>
          <button style={styles.button} type="button" disabled={busy || (!batchId && !matchId)} onClick={writeSummary}>
            {busy ? 'Writing...' : summary ? 'Regenerate player summary' : 'Generate player summary'}
          </button>
          {summary && <p aria-live="polite" style={styles.text}>{summary}</p>}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </article>
  );
}

export default function MatchPossession({ stats, team, matchId, batchId }) {
  const flags = useOutletContext();
  if (!flags.team_possession && !flags.player_possession && !flags.most_possession && !flags.written_player_summary) return null;
  if (!stats) return <p style={styles.empty}>Possession was not recorded for this upload.</p>;
  if (!stats.seconds) return <p style={styles.empty}>No clear ball control was detected in this footage.</p>;

  const teams = stats.teams.filter(side => !team || side.team.toLowerCase() === team.toLowerCase());
  return (
    <section style={styles.section} aria-label="Ball possession">
      <h2 style={styles.name}>Ball possession</h2>
      <p style={styles.note}>Estimated from {flags.show_possession_seconds && timeLabel(stats.seconds) + ' of '}visible control across both teams. Only identified players are ranked.</p>
      {stats.seconds < 10 && <p style={styles.note}>Very little control was measured. Percentages may be unrepresentative.</p>}
      <div style={styles.grid}>
        {teams.map(side => (
          <TeamPossession key={side.team} side={side} flags={flags} matchId={matchId} batchId={batchId} />
        ))}
      </div>
    </section>
  );
}

const styles = {
  section: { width: '92%', margin: '24px auto', color: '#102215' },
  empty: { width: '92%', margin: '18px auto', color: '#526356', fontSize: 14 },
  name: { fontSize: 21, fontWeight: 800, margin: 0 },
  note: { margin: '6px 0', fontSize: 14, color: '#526356', lineHeight: 1.5 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: 18, marginTop: 14 },
  card: { background: 'white', border: '1px solid #dce9df', borderRadius: 20, padding: 'clamp(16px, 2vw, 26px)', minWidth: 0, overflowWrap: 'anywhere' },
  row: { display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' },
  percent: { fontSize: 27, color: '#006b2b', fontWeight: 800 },
  track: { height: 8, borderRadius: 6, background: '#e4f2e7', marginTop: 12 },
  bar: { height: '100%', borderRadius: 6, background: '#0abc3a' },
  leader: { marginTop: 16, padding: '12px 16px', background: '#e8f9eb', color: '#075328', lineHeight: 1.65, borderRadius: 12 },
  block: { marginTop: 18 },
  person: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '10px 0', borderBottom: '1px solid #edf2ee', fontSize: 15 },
  label: { display: 'block', fontWeight: 700 },
  select: { display: 'block', margin: '10px 0', padding: '10px', font: 'inherit', fontWeight: 500, width: '100%', background: '#fff', border: '1px solid #bcd6c4', borderRadius: 10 },
  button: { background: '#12ed39', color: '#102215', font: 'inherit', fontWeight: 700, padding: '11px 16px', borderRadius: 12, cursor: 'pointer', border: 0 },
  text: { margin: '12px 0 0', lineHeight: 1.65 },
};
