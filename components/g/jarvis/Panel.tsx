// One labelled panel of Jarvis's grid: a kit card under a kit heading. The
// page and the parts that fill a region share it, so every region is labelled
// the same way.
import type { ReactNode } from 'react';
import { GSectionHeader } from '../Frame';
import { GEmpty } from '../States';
import { GCard } from '../Surfaces';

export const NOT_BUILT = 'Not built yet';

export type PanelProps = {
  /** Names the heading's id. */
  name: string;
  title: string;
  /** `page` is the page's h1. */
  heading?: 'page' | 'h2' | 'h3';
  /** A `div` is not a landmark of its own, so it is not labelled: its wrapper is. */
  as?: 'section' | 'li' | 'div';
  /** The region or tier the browser checks find it by. */
  region?: string;
  tier?: string;
  /** What the panel holds; "Not built yet" when left out. */
  children?: ReactNode;
};

export function Panel({ name, title, heading = 'h2', as = 'section', region, tier, children }: PanelProps) {
  const id = `jarvis-${name}-title`;
  return (
    <GCard as={as} p={16} className="jarvis-panel" aria-labelledby={as === 'div' ? undefined : id} data-region={region} data-tier={tier}>
      {heading === 'page' ? <GSectionHeader title={title} size="page" id={id} /> : <GSectionHeader title={title} size={22} as={heading} id={id} />}
      {children === undefined ? <GEmpty inline title={NOT_BUILT} /> : children}
    </GCard>
  );
}
