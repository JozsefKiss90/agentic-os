// The Timeline section's drawing, worked out from the timeline route's answer:
// a bar per month, stacked by tier in tier order from the bottom, on a scale
// of whole moves. Kept apart from the component so it is checked strictly.
import type { Timeline, TimelineTier } from '@/engine/routes/timeline';

export const CHART = { width: 720, height: 260, left: 40, right: 12, top: 12, bottom: 30 } as const;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A YYYY-MM as the chart labels it: "Sep 2026". */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-');
  return `${MONTH_NAMES[Number(number) - 1] ?? number} ${year}`;
}

/** A tier as the legend and the table name it: its id and name, or "No tier" for a tool the matrix lacks. */
export function tierLabel(tier: TimelineTier): string {
  if (tier.id === null) return 'No tier';
  return tier.name === null ? tier.id : `${tier.id} ${tier.name}`;
}

/**
 * The colour of the tier in column `index`: the kit's chart series, then its
 * categorical colours. Placeholders, like every chart colour, until the design
 * direction chooses them; a tool the matrix lacks is drawn dim.
 */
export function tierColour(tier: TimelineTier, index: number): string {
  if (tier.id === null) return 'var(--g-dim)';
  const n = index + 1;
  return `var(--g-series-${n}, var(--g-cat-${n}, var(--g-muted)))`;
}

export type Segment = { tier: string; count: number; x: number; y: number; width: number; height: number; colour: string };
export type Bar = { month: string; label: string; total: number; x: number; centre: number; showLabel: boolean; segments: Segment[] };
export type Tick = { value: number; y: number };

/** A step of whole moves that gives at most five ticks above zero. */
function step(max: number): number {
  for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) if (max / s <= 5) return s;
  return Math.ceil(max / 5);
}

/** The bars, their stacked segments and the scale's ticks. A month with no move has a bar with no segment. */
export function layoutTimeline(timeline: Timeline): { bars: Bar[]; ticks: Tick[] } {
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const max = Math.max(1, ...timeline.months.map((m) => m.total));
  const unit = step(max);
  const top = Math.ceil(max / unit) * unit;
  const y = (value: number) => CHART.top + plotHeight - (value / top) * plotHeight;
  const ticks: Tick[] = [];
  for (let value = 0; value <= top; value += unit) ticks.push({ value, y: y(value) });

  const count = Math.max(1, timeline.months.length);
  const band = plotWidth / count;
  const width = Math.min(48, band * 0.7);
  // At most about twelve month labels, so they never overlap.
  const every = Math.ceil(count / 12);
  const bars = timeline.months.map((month, i) => {
    const x = CHART.left + i * band + (band - width) / 2;
    let base = 0;
    const segments: Segment[] = [];
    month.counts.forEach((n, column) => {
      const tier = timeline.tiers[column];
      if (n === 0 || tier === undefined) return;
      segments.push({ tier: tier.id ?? 'none', count: n, x, y: y(base + n), width, height: y(base) - y(base + n), colour: tierColour(tier, column) });
      base += n;
    });
    return { month: month.month, label: monthLabel(month.month), total: month.total, x, centre: x + width / 2, showLabel: i % every === 0, segments };
  });
  return { bars, ticks };
}
