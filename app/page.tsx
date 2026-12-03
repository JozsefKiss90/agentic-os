// Jarvis: the seven regions of the reference grid (the Jarvis spec's layout
// table), built from the G kit alone. Filled: the top strip and the tier cards,
// which read the summary and graph routes; the section tabs, the focus panel
// and the centre, which share the page state and are drawn by the kit's
// Workspace; and the stack findings panel, which reads the graph route. Still
// empty and labelled: the lower row's Usage, Skills catalogue and Brain
// observatory, until the tickets that fill them.
import { GPage } from '@/components/g/Frame';
import { BrainPanel } from '@/components/g/jarvis/BrainPanel';
import { FindingsPanel } from '@/components/g/jarvis/FindingsPanel';
import { Panel } from '@/components/g/jarvis/Panel';
import { SkillsCatalogue } from '@/components/g/jarvis/SkillsCatalogue';
import { jarvisSettings } from '@/components/g/jarvis/settings';
import { TierCards } from '@/components/g/jarvis/TierCards';
import { TopStrip } from '@/components/g/jarvis/TopStrip';
import { UsagePanel } from '@/components/g/jarvis/UsagePanel';
import { Workspace } from '@/components/g/jarvis/Workspace';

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
          <TopStrip />
        </Panel>
        <Workspace settings={settings} />
        <Panel name="findings" region="findings" title="Stack findings">
          <FindingsPanel />
        </Panel>
        <div className="jarvis-lower" data-region="lower">
          <Panel name="usage" region="usage" title="Usage">
            <UsagePanel />
          </Panel>
          <Panel name="skills" region="skills" title="Skills catalogue">
            <SkillsCatalogue />
          </Panel>
          <Panel name="brain" region="brain" title="Brain observatory">
            <BrainPanel />
          </Panel>
        </div>
        <Panel name="tiers" region="tiers" title="Tiers">
          <TierCards />
        </Panel>
      </main>
    </GPage>
  );
}
