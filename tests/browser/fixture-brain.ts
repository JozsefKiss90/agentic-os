// The brain store the fixture vault's server reads (AGENTIC_OS_BRAIN_STORE):
// four markdown pages in three folders, with three wikilinks between them, in
// a temp folder the server removes when it stops. The day-one server sets no
// store, so its brain observatory says it is not configured.
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '../fixture-roadmap';

export const BRAIN_PAGES: Record<string, string> = {
  'index.md': '# Index\n\nSee [[alpha]] and [[people/bob|Bob]].\n',
  'projects/alpha.md': '# Alpha project\n\nAlpha links to [[beta]].\n\nSecond paragraph here.\n',
  'projects/beta.md': '# Beta\n\nBeta text.\n',
  'people/bob.md': 'Bob has no heading.\n',
};

/** Writes the store and returns its folder. */
export function makeBrainStore(): string {
  const store = makeTempDir('brain-store');
  for (const [file, text] of Object.entries(BRAIN_PAGES)) {
    const full = path.join(store, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  return store;
}
