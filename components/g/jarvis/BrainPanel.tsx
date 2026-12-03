'use client';

// The brain observatory (the Jarvis spec, stories 58 and 59): the radial of
// the markdown store the brain route reads, in the lower row. Which store is a
// setting with no default (AGENTIC_OS_BRAIN_STORE); until one is set the panel
// says the store is not configured, and a store that is not there, or holds
// no markdown, is said plainly too, so an empty panel always has a reason.
import { GEmpty, GErrorLine } from '../States';
import type { BrainAnswer } from '@/engine/routes/brain';
import { BrainRadial } from './BrainRadial';
import { folderColour, plural } from './brain-ring';
import { useBrain } from './use-brain';

export function BrainPanel() {
  const { brain, error, reload } = useBrain();
  if (brain === null) {
    return error !== null ? <GErrorLine onRetry={reload}>{`The brain store could not be read: ${error}`}</GErrorLine> : <p className="jv-loading">Reading the brain store…</p>;
  }
  return (
    // The lower row is short, so the panel's contents scroll inside it; the
    // scrolling box is a tab stop, so the keyboard can scroll it too.
    <div className="jv-brain" data-brain={brain.state} role="group" aria-label="Brain store" tabIndex={0}>
      {error !== null && <p className="jv-stale">{`The brain store could not be refreshed (${error}); this is the last answer read.`}</p>}
      <BrainBody brain={brain} />
    </div>
  );
}

function BrainBody({ brain }: { brain: BrainAnswer }) {
  switch (brain.state) {
    case 'not-configured':
      return <GEmpty inline title="Not configured" body={`No brain store is set, so there is nothing to draw. The store is a markdown folder named by the ${brain.setting} environment variable on the server.`} />;
    case 'missing':
      return <GEmpty inline title="Store missing" body={`The brain store is set to ${brain.store}, but there is no folder there.`} />;
    case 'empty':
      return <GEmpty inline title="No pages" body={`The brain store at ${brain.store} holds no markdown pages.`} />;
    case 'read':
      return (
        <>
          <p className="jv-brain-summary">
            {`${plural(brain.totalPages, 'page')} in ${plural(brain.clusters.length, 'folder')}, ${plural(brain.totalChunks, 'chunk')}, ${plural(brain.wikilinks, 'wikilink')}.`}
          </p>
          <BrainRadial
            data={brain}
            aside={
              <ul className="jv-brain-legend" aria-label="Folders">
                {brain.clusters.map((cl, c) => (
                  <li key={cl.key}>
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
                      <circle cx="5" cy="5" r="5" fill={folderColour(c)} />
                    </svg>
                    {`${cl.name} (${cl.pages})`}
                  </li>
                ))}
              </ul>
            }
          />
          <p className="jv-brain-store">
            {brain.freshPct !== null && `${brain.freshPct}% changed in the last 30 days. `}
            {`Read from ${brain.store}.`}
          </p>
        </>
      );
  }
}
