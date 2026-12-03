// Jarvis: the seven regions of the reference grid (the Jarvis spec's layout
// table), built from the G kit alone. The section tabs, the focus panel and
// the centre share the page state and are drawn by the kit's Workspace; the
// other regions are empty and labelled until the ticket that fills them.
import { GPage } from '@/components/g/Frame';
import { FindingsPanel } from '@/components/g/jarvis/FindingsPanel';
import { Panel } from '@/components/g/jarvis/Panel';
import { jarvisSettings } from '@/components/g/jarvis/settings';
import { Workspace } from '@/components/g/jarvis/Workspace';

const TIERS = ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

// Served per request, so the settings' environment variables are read when the
// page is served, not when it is built.
export const dynamic = 'force-dynamic';

export default function JarvisPage() {
  const settings = jarvisSettings();
  return (
    <GPage>
      <a className="jarvis-skip" href="#jarvis-main">
        Skip to the page
      </a>
      <main id="jarvis-main" tabIndex={-1} className="jarvis-grid">
        <Panel name="strip" region="strip" title="Jarvis" heading="page">
          {null}
        </Panel>
        <Workspace settings={settings} />
        <Panel name="findings" region="findings" title="Stack findings">
          <FindingsPanel />
        </Panel>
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
