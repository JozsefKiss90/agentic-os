'use client';

// The Timeline section (the Jarvis spec, stories 22 and 23): the moves of the
// move log per month, stacked by tier, from GET /api/timeline. On day one the
// log is empty and the section says so plainly, so an empty chart is never
// mistaken for a fault. The chart is drawn for the eye; the table under it
// holds the same counts for anyone who reads the page without it.
import { useMemo } from 'react';
import { GTable } from '../Lists';
import { GEmpty, GErrorLine } from '../States';
import type { Timeline, TimelineMonth } from '@/engine/routes/timeline';
import { CHART, layoutTimeline, monthLabel, tierColour, tierLabel } from './timeline-chart';
import { useTimeline } from './use-timeline';

export function TimelineSection() {
  const { timeline, error, reload } = useTimeline();
  if (timeline === null) {
    return error !== null ? <GErrorLine onRetry={reload}>{`The move log could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">Reading the move log…</p>;
  }
  return (
    <div className="jv-timeline" data-timeline="">
      {error !== null && <p className="jv-stale">{`The move log could not be refreshed (${error}); this is the last one read.`}</p>}
      {timeline.moves === 0 ? (
        <div data-timeline-empty="">
          <GEmpty inline title="No moves yet" body="The move log is empty: no tool has been promoted or retired yet. Each move will be counted here under its month and tier." />
        </div>
      ) : (
        <TimelineChart timeline={timeline} />
      )}
      {timeline.unreadable > 0 && (
        <p className="jv-timeline-note">
          {timeline.unreadable === 1 ? 'One line of the move log does not read as a move and is not counted.' : `${timeline.unreadable} lines of the move log do not read as a move and are not counted.`}
        </p>
      )}
    </div>
  );
}

function TimelineChart({ timeline }: { timeline: Timeline }) {
  const { bars, ticks } = useMemo(() => layoutTimeline(timeline), [timeline]);
  const first = timeline.months[0]?.month ?? '';
  const last = timeline.months.at(-1)?.month ?? '';
  const span = first === last ? monthLabel(first) : `${monthLabel(first)} to ${monthLabel(last)}`;
  const summary = `${timeline.moves === 1 ? 'One move' : `${timeline.moves} moves`}, ${span}, stacked by tier.`;
  const columns = [
    { key: 'month', label: 'Month', render: (m: TimelineMonth) => monthLabel(m.month) },
    ...timeline.tiers.map((tier, i) => ({ key: `tier-${tier.id ?? 'none'}`, label: tierLabel(tier), numeric: true, render: (m: TimelineMonth) => m.counts[i] ?? 0 })),
    { key: 'total', label: 'Total', numeric: true, render: (m: TimelineMonth) => m.total },
  ];
  return (
    <>
      <p className="jv-timeline-summary">{summary}</p>
      <svg className="jv-timeline-chart" data-timeline-chart="" viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={`Moves per month, stacked by tier: ${summary}`}>
        {ticks.map((t) => (
          <g key={t.value}>
            <line x1={CHART.left} x2={CHART.width - CHART.right} y1={t.y} y2={t.y} stroke="var(--g-line)" strokeWidth={t.value === 0 ? 1 : 0.5} />
            <text className="jv-timeline-axis" x={CHART.left - 6} y={t.y} textAnchor="end" dominantBaseline="middle">
              {t.value}
            </text>
          </g>
        ))}
        {bars.map((bar) => (
          <g key={bar.month} data-month={bar.month} data-total={bar.total}>
            {bar.segments.map((s) => (
              <rect key={s.tier} data-tier={s.tier} data-count={s.count} x={s.x} y={s.y} width={s.width} height={s.height} fill={s.colour} />
            ))}
            {bar.showLabel && (
              <text className="jv-timeline-axis" x={bar.centre} y={CHART.height - CHART.bottom + 18} textAnchor="middle">
                {bar.label}
              </text>
            )}
          </g>
        ))}
      </svg>
      <ul className="jv-legend" aria-label="Tiers">
        {timeline.tiers.map((tier, i) => (
          <li key={tier.id ?? 'none'}>
            <svg width="12" height="12" aria-hidden="true">
              <rect width="12" height="12" fill={tierColour(tier, i)} />
            </svg>
            {tierLabel(tier)}
          </li>
        ))}
      </ul>
      <div className="jv-timeline-table">
        <GTable caption="Moves per month by tier" showCaption sticky={false} columns={columns} rows={timeline.months} rowKey={(m) => m.month} />
      </div>
    </>
  );
}
