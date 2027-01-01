import { useState } from 'react';
import {
  ResponsiveContainer, CartesianGrid, XAxis, YAxis, Tooltip,
  LineChart, Line, ReferenceLine, BarChart, Bar, LabelList, Rectangle,
} from 'recharts';

// Short labels keep the graph readable. Full names stay in the table and on hover.
function teamCode(name) {
  const words = name.trim().split(/\s+/);
  if (words.length === 2) return (words[0][0] + words[1].slice(0, 2)).toUpperCase();
  if (words.length >= 3) return words.slice(0, 3).map(word => word[0]).join('').toUpperCase();
  return name.slice(0, 3).toUpperCase();
}

// Recharts puts the row under the mouse or keyboard cursor in payload[0].payload.
function GraphHint({ active, payload, showGoals, showFouls }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  return (
    <div className="graph-hint">
      {row.name || row.title}
      {row.team && <small>{row.team}</small>}
      {row.date && <small>{new Date(row.date).toLocaleDateString()}</small>}
      <small>
        {showGoals && <>{row.goals} {row.goals === 1 ? 'goal' : 'goals'}</>}
        {showGoals && showFouls && ' · '}
        {showFouls && <>{row.fouls} {row.fouls === 1 ? 'foul' : 'fouls'}</>}
      </small>
    </div>
  );
}

export default function PerformanceChart({
  data = [], compare, heading, eventFilter = '', overview = false, lineGraph = true, barGraph = true,
}) {
  // 1. Choose the graph and the records to plot.
  const [mode, setMode] = useState(compare ? 'bar' : 'line');
  const [showAll, setShowAll] = useState(false);
  if (!data.length || (!lineGraph && !barGraph)) return null;

  let graph = mode;
  if (!lineGraph) graph = 'bar';
  if (!barGraph) graph = 'line';
  const title = compare ? compare + ' comparison' : 'Match breakdown';
  const rows = data.slice();
  if (overview) {
    rows.sort((a, b) => (b.goals + b.fouls) - (a.goals + a.fouls));
  }
  // Keep selected names in chip order and matches in History order.
  const canExpand = (!compare || overview) && rows.length > 5;
  let visible = rows;
  if (canExpand && !showAll) visible = rows.slice(0, 5);

  // Use the same scale for goals and fouls. Limit the grid to five steps.
  let highest = 1;
  const showGoals = eventFilter !== 'foul';
  const showFouls = eventFilter !== 'goal';
  let chartLabel = 'Goals and fouls chart';
  if (!showGoals) chartLabel = 'Fouls chart';
  if (!showFouls) chartLabel = 'Goals chart';
  for (const row of rows) {
    if (showGoals) highest = Math.max(highest, row.goals);
    if (showFouls) highest = Math.max(highest, row.fouls);
  }
  const step = Math.ceil(highest / 5);
  const maximum = Math.ceil(highest / step) * step;
  const ticks = [];
  for (let tick = 0; tick <= maximum; tick += step) ticks.push(tick);

  function label(row, index) {
    if (compare === 'Player') return row.name.split(' ').at(-1);
    if (compare === 'Team') return teamCode(row.name);
    if (row.opponent) return teamCode(row.opponent);
    return 'M' + (index + 1);
  }

  // 2. Give each match its own position, even if the same opponent appears twice.
  const chartData = visible.map((row, index) => ({
    ...row,
    position: index,
    label: label(row, index),
  }));
  // Leave room for long surnames when comparing players on small screens.
  let columnWidth = compare === 'Player' ? 79 : 50;
  for (const row of chartData) {
    columnWidth = Math.max(columnWidth, row.label.length * 9 + 8);
  }

  // When both lines follow the same path, leave a green edge around the orange line.
  const linesOverlap = !eventFilter && chartData.every(row => row.goals === row.fouls);
  const goalWidth = linesOverlap ? 7 : 3;
  const singleRow = chartData.length === 1 ? chartData[0] : null;

  // Using Rectangle keeps the number 0 visible even when a bar has no height.
  const barShape = <Rectangle radius={[4, 4, 0, 0]} />;
  const Graph = graph === 'line' ? LineChart : BarChart;

  // 3. Each dataKey tells Recharts which value to read from a row.
  return (
    <section className="performance-chart" data-graph={graph} aria-label={chartLabel}>
      <style>{chartCss}</style>
      <h2>{heading || title}</h2>
      <div className="perf-switch graph-switch" role="group" aria-label="Graph type">
        {lineGraph && (
          <button type="button" aria-pressed={graph === 'line'} onClick={() => setMode('line')}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m2 18 7-7 4 4 9-10m-6 0h6v6" /></svg>
            Line graph
          </button>
        )}
        {barGraph && (
          <button type="button" aria-pressed={graph === 'bar'} onClick={() => setMode('bar')}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 21V11M12 21V3M20 21V7" /></svg>
            Bar graph
          </button>
        )}
      </div>
      <div className="graph-legend">
        {showGoals && <span>Goals</span>}
        {showFouls && <span className="foul-label">Fouls</span>}
      </div>
      <div className="graph-scroll">
        <div className="graph-plot" style={{ minWidth: 35 + chartData.length * columnWidth }}>
          <ResponsiveContainer width="100%" height="100%">
            <Graph data={chartData} margin={{ top: 24, right: 7, bottom: 0, left: 0 }}
              barGap={2} barCategoryGap="16%" maxBarSize={43}>
              <CartesianGrid vertical={false} stroke="#c8cecb" />
              <XAxis dataKey="position" tickFormatter={index => chartData[index].label}
                scale="band" interval={0} tickLine={false}
                height={31} tickMargin={8} stroke="#26382b" />
              <YAxis domain={[0, maximum]} ticks={ticks} interval={0} tickLine={false}
                width={28} tickMargin={9} stroke="#26382b" />
              <Tooltip content={<GraphHint showGoals={showGoals} showFouls={showFouls} />} cursor={false} isAnimationActive={false} />

              {graph === 'line' ? (
                <>
                  {/* A single result has no second point to join. Show its values as dashed guides. */}
                  {singleRow && (
                    <>
                      {showGoals && <ReferenceLine y={singleRow.goals} stroke="var(--goal)" strokeWidth={goalWidth} strokeDasharray="7 5" />}
                      {showFouls && <ReferenceLine y={singleRow.fouls} stroke="var(--foul)" strokeWidth={3} strokeDasharray="7 5" />}
                    </>
                  )}
                  {showGoals && <Line dataKey="goals" name="Goals" stroke="var(--goal)" strokeWidth={goalWidth} activeDot={false}
                    dot={{ r: 7, fill: 'var(--goal)', strokeWidth: 0 }} isAnimationActive={false} />}
                  {showFouls && <Line dataKey="fouls" name="Fouls" stroke="var(--foul)" strokeWidth={3} activeDot={false}
                    dot={{ r: 5, fill: 'var(--foul)', strokeWidth: 0 }} isAnimationActive={false} />}
                </>
              ) : (
                <>
                  {showGoals && <Bar dataKey="goals" name="Goals" fill="var(--goal)" shape={barShape} isAnimationActive={false}>
                    <LabelList dataKey="goals" position="top" fill="#081a0e" />
                  </Bar>}
                  {showFouls && <Bar dataKey="fouls" name="Fouls" fill="var(--foul)" shape={barShape} isAnimationActive={false}>
                    <LabelList dataKey="fouls" position="top" fill="#081a0e" />
                  </Bar>}
                </>
              )}
            </Graph>
          </ResponsiveContainer>
        </div>
      </div>
      {canExpand && (
        <button type="button" className="perf-text-button" aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : 'Show all (' + rows.length + ')'}
        </button>
      )}
    </section>
  );
}

// 4. Styles
const chartCss = `
.performance-chart { --goal: #009924; --foul: #f58a04; }
.performance-chart h2 { font-size: clamp(21px, 3.5vw, 27px); line-height: 1.25; margin: 0 3px 12px; font-weight: 800; letter-spacing: -.035em; }
.performance-chart .graph-switch { background: transparent; gap: 6px; }
.graph-switch svg { height: 1.22em; width: 1.22em; stroke: currentColor; fill: none; stroke-width: 2.6; }
.graph-legend, .graph-legend span { display: flex; align-items: center; justify-content: center; }
.graph-legend { gap: 24px; margin-top: 12px; font-weight: 600; font-size: 14px; }
.graph-legend span::before { content: ''; background: var(--goal); border-radius: 50%; width: 13px; height: 13px; margin-right: 6px; }
.graph-legend .foul-label::before { background: var(--foul); }
.graph-scroll { width: 100%; overflow-x: auto; scrollbar-width: thin; }
.graph-plot { height: clamp(205px, 32vw + 69px, 304px); overflow: hidden; }
.graph-plot .recharts-text { fill: #081a0e; font-size: 14px; font-weight: 600; }
.graph-hint { width: max-content; max-width: 158px; padding: 9px 12px; color: white; background: #102f1d; border-radius: 9px; font-size: 13px; font-weight: 600; text-align: center; overflow-wrap: anywhere; }
.graph-hint small { display: block; font-size: 12px; margin-top: 3px; font-weight: 400; }
@media (min-width: 651px) {
  .graph-plot { height: clamp(210px, 23vw, 260px); }
  .graph-plot .recharts-text { font-size: 12px; }
}
`;
