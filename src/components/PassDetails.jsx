import { useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { isConfirmedTeam, countPassesByTeam, getPassDetails, getTeamNames, isEventVisible } from '../services/eventVisibility';

// The same pair appears in the passes list and under a goal.
export function PassPair({ event, match }) {
  const { passer, receiver } = getPassDetails(event, match);
  return (
    <div style={styles.passPair}>
      <span>{passer}</span>
      <span style={styles.passArrow} aria-label="passed to">→</span>
      <span>{receiver}</span>
    </div>
  );
}

// Both team passes and the passes before a goal use this list.
export function PassList({ passes, match, label }) {
  return (
    <ol aria-label={label} style={styles.passEvents}>
      {passes.map((pass, index) => (
        <li key={pass.eventId ?? index}><PassPair event={pass} match={match} /></li>
      ))}
    </ol>
  );
}

export default function PassDetails({ match, teamNames = getTeamNames(match), team = '' }) {
  const flags = useOutletContext() || {};
  if (!flags.show_pass_count) return null;

  // Keep both teams when calculating totals so a side with zero passes still appears.
  const events = (match.events || []).filter(isEventVisible);
  let totals = countPassesByTeam(events, teamNames, flags.show_pass_details);
  if (!flags.show_unconfirmed_teams) totals = totals.filter(row => isConfirmedTeam(row.team));
  if (team) totals = totals.filter(row => row.team === team);

  let rowStyle = styles.passTeam;
  if (flags.show_pass_details) rowStyle = styles.passCard;

  return (
    <section style={styles.passSection}>
      <h3 style={styles.passTitle}>Passes by team</h3>
      {totals.length === 0 && <p style={styles.insightText}>No passes recorded.</p>}
      <dl style={styles.passList}>
        {totals.map(row => (
          <div key={row.team} style={rowStyle}>
            <dt>{row.team}</dt>
            <dd style={styles.passNumber}>{row.count}</dd>
            {row.passes && (
              <dd style={styles.passRows}>
                <PassList match={match} passes={row.passes} label={'Passes by ' + row.team} />
              </dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}

// #region Styles
const styles = {
  passEvents: { listStyle: 'none' },
  passSection: {
    marginTop: 16,
    color: AppColors.textPrimary,
  },
  passTitle: {
    fontSize: 15,
    margin: '0 0 8px',
  },
  passList: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 10,
    margin: 0,
  },
  passTeam: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: '1 1 150px',
    maxWidth: 300,
    gap: 12,
    padding: '10px 14px',
    fontSize: 14,
    overflowWrap: 'anywhere',
    backgroundColor: AppColors.white,
    border: '1px solid #dce9df',
    borderRadius: 12,
  },
  passCard: {
    display: 'grid',
    gridTemplateColumns: '1fr auto',
    alignContent: 'start',
    alignItems: 'center',
    flex: '1 1 330px',
    minWidth: 0,
    padding: '12px 16px',
    backgroundColor: AppColors.white,
    border: '1px solid #dce9df',
    borderRadius: 12,
    fontSize: 15,
    fontWeight: 600,
    overflowWrap: 'anywhere',
  },
  passRows: {
    gridColumn: '1 / -1',
    maxHeight: 260,
    overflowY: 'auto',
    margin: '8px 0 0',
  },
  passPair: {
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    gap: 10,
    borderTop: '1px solid #e6eee8',
    padding: '9px 0',
    fontSize: 14,
    fontWeight: 400,
    lineHeight: 1.45,
    overflowWrap: 'anywhere',
  },
  passArrow: {
    color: '#087436',
    fontWeight: 700,
    fontSize: 18,
  },
  passNumber: {
    fontSize: 18,
    fontWeight: 700,
    margin: 0,
    color: '#087436',
  },
  insightText: {
    fontFamily: FontFamily,
    fontSize: '15px',
    color: AppColors.textPrimary,
    lineHeight: 1.5,
  },
};
// #endregion
