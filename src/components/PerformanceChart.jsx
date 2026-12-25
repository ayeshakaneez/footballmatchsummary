import { useState } from 'react';

// Pass compare="Player" or compare="Team" to rank names. Omit it to keep match order.
export default function PerformanceChart({ data = [], compare }) {
  // 1. Logic
  const [showAll, setShowAll] = useState(false);
  const rowLimit = 5;
  if (data.length === 0) return null;

  // Sort a copy so the table below the chart keeps its original order.
  const items = data.slice();
  let chartTitle = 'Match breakdown';
  if (compare) {
    chartTitle = compare + ' comparison';
    items.sort((first, second) => {
      const firstTotal = first.goals + first.fouls;
      const secondTotal = second.goals + second.fouls;
      return secondTotal - firstTotal;
    });
  }
  // The Show all button changes the rows without changing the scale.
  let visible = items;
  let buttonLabel = 'Show fewer';
  if (!showAll) {
    visible = items.slice(0, rowLimit);
    buttonLabel = 'Show all (' + items.length + ')';
  }

  // Use one scale for both colours. Start at 1 so zero counts are safe.
  let maximum = 1;
  for (const item of items) {
    maximum = Math.max(maximum, item.goals, item.fouls);
  }

  // Both bars use the same formula. For example, 3 out of 5 fills 60%.
  function renderBar(label, count, colourClass) {
    const width = (count / maximum) * 100 + '%';
    return (
      <div className="chart-bar" role="img" aria-label={label + ' ' + count}>
        <div className="bar-track">
          <div className={colourClass} style={{ width }} />
        </div>
        <strong>{count}</strong>
      </div>
    );
  }

  // 2. Chart
  return (
    <section className="performance-chart" aria-label="Goals and fouls chart">
      <style>{chartCss}</style>
      <header>
        <h2>{chartTitle}</h2>
        <div className="chart-legend">
          <span className="goal-bar">Goals</span>
          <span className="foul-bar">Fouls</span>
        </div>
      </header>
      {visible.map(item => (
        <div className="chart-row" key={item.key ?? item.batchId ?? item.matchId}>
          <div className="chart-label">
            {item.name || item.title}
            {item.team && <small>{item.team}</small>}
            {item.date && <small>{new Date(item.date).toLocaleString()}</small>}
          </div>
          <div>
            {renderBar('Goals', item.goals, 'goal-bar')}
            {renderBar('Fouls', item.fouls, 'foul-bar')}
          </div>
        </div>
      ))}
      {items.length > rowLimit && (
        <button type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {buttonLabel}
        </button>
      )}
    </section>
  );
}

// #region Styles
const chartCss = `
/* Two bars per name. React calculates each bar's width. */
.performance-chart {
  margin: 16px 0 8px;
  padding: 16px 20px 10px;
  background: #f6f9f6;
  border: 1px solid #e2ebe3;
  border-radius: 14px;
}
.performance-chart header, .chart-legend, .chart-bar {
  display: flex;
  align-items: center;
  gap: 12px;
}
.performance-chart header {
  justify-content: space-between;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.performance-chart h2 { font-size: 17px; }
.chart-legend { font-size: 13px; color: #415146; }
.chart-legend span::before {
  content: '';
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border-radius: 3px;
}
.chart-row {
  display: grid;
  grid-template-columns: 30% 1fr;
  align-items: center;
  gap: 16px;
  padding: 10px 0;
  border-top: 1px solid #e2ebe3;
}
.chart-label { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.chart-label small { display: block; margin-top: 2px; font-size: 13px; font-weight: 400; color: #526056; }
.chart-bar { font-size: 13px; font-variant-numeric: tabular-nums; }
.chart-bar strong { min-width: 2ch; text-align: right; }
.chart-bar + .chart-bar { margin-top: 3px; }
.bar-track { flex: 1; background: #e4ece6; border-radius: 5px; }
.bar-track div { height: 9px; border-radius: 5px; }
.bar-track .goal-bar, .chart-legend .goal-bar::before { background: #13964c; }
.bar-track .foul-bar, .chart-legend .foul-bar::before { background: #df821d; }
.performance-chart button {
  display: block;
  margin: 2px auto;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 600;
  color: #17612c;
}
.performance-chart button:hover { text-decoration: underline; }

@media (max-width: 600px) {
  .performance-chart { padding: 14px 12px 6px; }
  .performance-chart header { gap: 6px; }
  .performance-chart h2 { font-size: 15px; }
  .chart-legend, .chart-bar { font-size: 12px; gap: 8px; }
  .chart-label { font-size: 12px; }
  .chart-row { grid-template-columns: 38% 1fr; gap: 10px; }
  .chart-label small { font-size: 11px; }
}
`;
// #endregion
