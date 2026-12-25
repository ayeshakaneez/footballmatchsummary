import { useOutletContext } from 'react-router-dom';
import { AppColors, FontFamily } from '../theme';
import { getSavedScore, getTeamNames, unassignedGoalNotice } from '../services/eventVisibility';

// Only the summary page needs to pass a team selection handler.
export default function Scoreboard({ match, teamNames = getTeamNames(match), team = '', onSelectTeam }) {
  const flags = useOutletContext() || {};
  const showScoreboardButtons = onSelectTeam && flags.summary_team_filter && !flags.summary_team_chips;

  // The scoreboard uses index 0 for the left team and 1 for the right.
  const matchDate = match.match?.matchDate;
  let dateLabel = 'Today';
  if (matchDate) dateLabel = new Date(matchDate).toLocaleDateString();
  const scoreNotice = unassignedGoalNotice(match);

  function getScore(index) {
    // The live result has scores in team order. Saved matches use team IDs.
    if (match.score_sheet) return match.score_sheet[index]?.score ?? 0;

    return getSavedScore(match, index);
  }

  function renderScoreboardTeam(index) {
    const name = teamNames[index];
    let highlighted = index === 0;
    if (showScoreboardButtons && team) highlighted = team === name;

    let colour = '#9e9e9e';
    let opacity = 0.6;
    if (highlighted) {
      colour = AppColors.primary;
      opacity = 1;
    }
    const logoStyle = { ...styles.teamLogo, opacity };
    const badge = (
      <>
        <span style={logoStyle}>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none"
            stroke={colour} strokeWidth="2">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
        </span>
        <span style={styles.teamName}>{name}</span>
      </>
    );
    if (!showScoreboardButtons) return <div style={styles.teamColumn}>{badge}</div>;
    return (
      <button type="button" className="summary-team" style={styles.teamColumn}
        title={'Show results for ' + name} aria-pressed={team === name} onClick={() => onSelectTeam(name)}>
        {badge}
      </button>
    );
  }

  // A goal with an unknown team shows a notice in place of the score.
  let score = <span style={styles.scoreNotice}>{scoreNotice}</span>;
  if (!scoreNotice) {
    score = (
      <>
        <span style={styles.scoreNumber}>{getScore(0)}</span>
        <span style={styles.scoreDash}>-</span>
        <span style={styles.scoreNumber}>{getScore(1)}</span>
      </>
    );
  }

  return (
    <div style={styles.scoreboard}>
      <style>{scoreboardCss}</style>
      <div style={styles.scoreboardCard}>
        <div style={styles.cardHeader}>
          <div style={styles.leagueBadge}>
            <span style={styles.leagueText}>Goals in the uploaded footage</span>
          </div>
          <span style={styles.statusTextSmall}>{dateLabel}</span>
        </div>
        <div style={styles.teamsRow} role="group" aria-label="Match scoreboard">
          {renderScoreboardTeam(0)}
          <div style={styles.teamColumn}>
            <div style={styles.scoreDisplay}>{score}</div>
            {showScoreboardButtons && (
              <button type="button" className="summary-all-teams" aria-pressed={!team}
                onClick={() => onSelectTeam('')}>All Teams</button>
            )}
          </div>
          {renderScoreboardTeam(1)}
        </div>
      </div>
    </div>
  );
}

// #region Styles
const scoreStyle = {
  fontFamily: FontFamily,
  fontSize: '36px',
  fontWeight: '800',
};

const styles = {
  scoreboard: {
    padding: '16px 16px 8px',
  },
  scoreboardCard: {
    backgroundColor: AppColors.white,
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid #e0e0e0',
  },
  cardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '16px',
  },
  leagueBadge: {
    padding: '6px 12px',
    backgroundColor: `${AppColors.primary}1A`,
    borderRadius: '20px',
  },
  leagueText: {
    fontFamily: FontFamily,
    fontSize: '12px',
    fontWeight: '600',
    color: AppColors.primary,
  },
  statusTextSmall: {
    fontFamily: FontFamily,
    fontSize: '12px',
    color: '#757575',
  },
  teamsRow: {
    display: 'flex',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  teamColumn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  teamLogo: {
    width: '64px',
    height: '64px',
    backgroundColor: '#f5f5f5',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamName: {
    fontFamily: FontFamily,
    fontSize: '14px',
    fontWeight: 'bold',
    marginTop: '8px',
  },
  scoreDisplay: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  scoreNotice: { fontSize: 14, textAlign: 'center', fontWeight: 600 },
  scoreNumber: scoreStyle,
  scoreDash: { ...scoreStyle, color: `${AppColors.primary}80` },
};

const scoreboardCss = `
.summary-team, .summary-all-teams {
  color: var(--text-primary);
  border: 1px solid #c9dfcf;
  border-radius: 16px;
  background: white;
  padding: 10px 20px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.summary-all-teams {
  margin-top: 8px;
  border-radius: 24px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.summary-team:hover, .summary-all-teams:hover { border-color: #22aa4d; background: #f2fcf4; }
.summary-team[aria-pressed="true"] { background: #edfff1; border-color: #19a646; color: #11632b; }
.summary-all-teams[aria-pressed="true"] { background: var(--primary); border-color: var(--primary); }
.summary-team:focus-visible, .summary-all-teams:focus-visible { outline: 2px solid #11632b; outline-offset: 3px; }
@media (max-width: 480px) {
  .summary-team { padding: 8px 2px; width: 32%; }
  .summary-all-teams { padding: 8px 7px; font-size: 12px; }
}
`;
// #endregion
