// Jarvis: the seven regions of the reference grid (the Jarvis spec's layout
// table), built from the G kit alone. Every region is empty and labelled
// until the ticket that fills it.
import type { ReactNode } from 'react';
import { GPage, GSectionHeader } from '@/components/g/Frame';
import { jarvisSettings } from '@/components/g/jarvis/settings';
import { NoteCentre } from '@/components/g/jarvis/NoteCentre';
import { GEmpty } from '@/components/g/States';
import { GCard } from '@/components/g/Surfaces';

const TIERS = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

const NOT_BUILT = 'Not built yet';

type PanelProps = {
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

/** One labelled panel of the grid, a kit card under a kit heading. */
function Panel({ name, title, heading = 'h2', as = 'section', region, tier, children }: PanelProps) {
  const id = `jarvis-${name}-title`;
  return (
    <GCard as={as} p={16} className="jarvis-panel" aria-labelledby={as === 'div' ? undefined : id} data-region={region} data-tier={tier}>
      {heading === 'page' ? <GSectionHeader title={title} size="page" id={id} /> : <GSectionHeader title={title} size={22} as={heading} id={id} />}
      {children === undefined ? <GEmpty inline title={NOT_BUILT} /> : children}
    </GCard>
  );
}

type PageProps = { searchParams: { note?: string | string[] } };

export default function JarvisPage({ searchParams }: PageProps) {
  // Read per request: the page reads its query string, so it is served dynamically.
  const settings = jarvisSettings();
  const note = typeof searchParams.note === 'string' && searchParams.note.length > 0 ? searchParams.note : null;
  return (
    <GPage>
      <a className="jarvis-skip" href="#jarvis-main">
        Skip to the page
      </a>
      <main id="jarvis-main" tabIndex={-1} className="jarvis-grid">
        <Panel name="strip" region="strip" title="Jarvis" heading="page">
          {null}
        </Panel>
        <nav aria-labelledby="jarvis-tabs-title" data-region="tabs">
          <Panel name="tabs" title="Sections" as="div" />
        </nav>
        <Panel name="focus" region="focus" title="Focus" />
        <Panel name="centre" region="centre" title="Centre">
          <NoteCentre initialNote={note} obsidianVault={settings.obsidianVault}>
            <GEmpty inline title={NOT_BUILT} />
          </NoteCentre>
        </Panel>
        <Panel name="findings" region="findings" title="Stack findings" />
        <div className="jarvis-lower" data-region="lower">
          <Panel name="usage" region="usage" title="Usage" />
          <Panel name="skills" region="skills" title="Skills catalogue" />
          <Panel name="brain" region="brain" title="Brain observatory" />
        </div>
        <Panel name="tiers" region="tiers" title="Tiers">
          <ul className="jarvis-tier-cards">
            {TIERS.map((tier) => (
              <Panel key={tier} name={`tier-${tier}`} tier={tier} title={tier} heading="h3" as="li" />
            ))}
          </ul>
        </Panel>
      </main>
    </GPage>
  );
}
