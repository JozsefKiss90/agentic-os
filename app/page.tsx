// Jarvis: the seven regions of the reference grid (the Jarvis spec's layout
// table), built from the G kit alone. Every region is empty and labelled
// until the ticket that fills it.
import { GPage, GSectionHeader } from '@/components/g/Frame';
import { GEmpty } from '@/components/g/States';
import { GCard } from '@/components/g/Surfaces';

const TIERS = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

const NOT_BUILT = 'Not built yet';

/** One labelled, empty panel of the grid. */
function Panel({ region, title, level = 'h2' }: { region: string; title: string; level?: 'h2' | 'h3' }) {
  const heading = `jarvis-${region}-title`;
  return (
    <GCard as="section" p={16} aria-labelledby={heading} className="jarvis-panel" data-region={region}>
      <GSectionHeader title={title} size={22} as={level} id={heading} />
      <GEmpty inline title={NOT_BUILT} />
    </GCard>
  );
}

export default function JarvisPage() {
  return (
    <GPage>
      <a className="jarvis-skip" href="#jarvis-main">
        Skip to the page
      </a>
      <main id="jarvis-main" tabIndex={-1} className="jarvis-grid">
        <GCard as="section" p={16} aria-labelledby="jarvis-strip-title" className="jarvis-panel" data-region="strip">
          <GSectionHeader title="Jarvis" size="page" id="jarvis-strip-title" />
        </GCard>
        <nav aria-labelledby="jarvis-tabs-title" data-region="tabs">
          <GCard p={16} className="jarvis-panel">
            <GSectionHeader title="Sections" size={22} id="jarvis-tabs-title" />
            <GEmpty inline title={NOT_BUILT} />
          </GCard>
        </nav>
        <Panel region="focus" title="Focus" />
        <Panel region="centre" title="Centre" />
        <Panel region="findings" title="Stack findings" />
        <div className="jarvis-lower" data-region="lower">
          <Panel region="usage" title="Usage" />
          <Panel region="skills" title="Skills catalogue" />
          <Panel region="brain" title="Brain observatory" />
        </div>
        <GCard as="section" p={16} aria-labelledby="jarvis-tiers-title" data-region="tiers">
          <GSectionHeader title="Tiers" size={22} id="jarvis-tiers-title" />
          <ul className="jarvis-tier-cards">
            {TIERS.map((tier) => (
              <GCard key={tier} as="li" p={16} aria-labelledby={`jarvis-tier-${tier}`} data-tier={tier} className="jarvis-panel">
                <GSectionHeader title={tier} size={22} as="h3" id={`jarvis-tier-${tier}`} />
                <GEmpty inline title={NOT_BUILT} />
              </GCard>
            ))}
          </ul>
        </GCard>
      </main>
    </GPage>
  );
}
