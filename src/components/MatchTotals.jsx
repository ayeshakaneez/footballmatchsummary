import { AppColors, FontFamily } from '../theme';
import { getHistoryEvents } from '../services/eventVisibility';

// Use the matches already on screen. No extra request is needed.
export default function MatchTotals({ matches = [], statsBar = false }) {
  // The normal top bar counts every recorded event, including passes.
  if (statsBar) {
    let totalEvents = 0;
    for (const match of matches) {
      totalEvents += match.eventCount || 0;
    }

    let matchLabel = 'Matches';
    if (matches.length === 1) matchLabel = 'Match';

    return (
      <div style={styles.statsBar}>
        <div style={styles.statItem}>
          <span style={styles.statNumber}>{matches.length}</span>
          <span style={styles.statLabel}>{matchLabel}</span>
        </div>
        <div style={styles.statDivider} />
        <div style={styles.statItem}>
          <span style={styles.statNumber}>{totalEvents}</span>
          <span style={styles.statLabel}>Events</span>
        </div>
        <div style={styles.statDivider} />
        <div style={styles.statItem}>
          <span style={styles.statNumber}>AI</span>
          <span style={styles.statLabel}>Powered</span>
        </div>
      </div>
    );
  }

  // Exam example. Count just the goals and fouls in the supplied matches.
  let totalGoals = 0;
  let totalFouls = 0;
  for (const match of matches) {
    const groups = getHistoryEvents(match);
    totalGoals += groups.Goals.length;
    totalFouls += groups.Fouls.length;
  }

  return (
    <div style={styles.totalContainer}>
      <p style={styles.goalText}>Total Goals: {totalGoals}</p>
      <p style={styles.foulText}>Total Fouls: {totalFouls}</p>
    </div>
  );
}

// #region Styles
const styles = {
  totalContainer: {
    display: 'flex',
    justifyContent: 'space-around',
    backgroundColor: 'white',
    padding: '20px',
    margin: '16px',
    borderRadius: '15px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
  },
  goalText: {
    color: 'green',
    fontSize: '20px',
    fontWeight: 'bold',
    margin: 0,
  },
  foulText: {
    color: 'red',
    fontSize: '20px',
    fontWeight: 'bold',
    margin: 0,
  },
  statsBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '24px',
    padding: '16px 20px',
    margin: '0 16px 16px',
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
  },
  statItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  statNumber: {
    fontFamily: FontFamily,
    fontSize: '20px',
    fontWeight: '800',
    color: AppColors.primary,
  },
  statLabel: {
    fontFamily: FontFamily,
    fontSize: '11px',
    color: '#9e9e9e',
    marginTop: '2px',
  },
  statDivider: {
    width: '1px',
    height: '32px',
    backgroundColor: '#e0e0e0',
  },
};
// #endregion
