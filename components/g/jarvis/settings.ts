// Jarvis's settings: the Obsidian vault name "Open in Obsidian" names, and the
// published framework map's address "Show in framework map" opens. Each has
// an environment variable that overrides it. They are read on the server, when
// the page is served (app/page.tsx is rendered per
// request), and handed to the client components as props, so a change takes
// effect on restart without a rebuild. Server-only: in the browser the
// environment is empty and the defaults would be used silently, so reading
// them there throws. (The `server-only` package is not installed, so the guard
// is a runtime check.)

import type { Env } from '@/engine/core/command-result';
import { envSetting } from '@/engine/core/setting';

/** Obsidian names a vault after its folder: the repo's vault is `vault/`. */
const DEFAULT_OBSIDIAN_VAULT = 'vault';
const OBSIDIAN_VAULT_ENV = 'AGENTIC_OS_OBSIDIAN_VAULT';

/** The production framework map, as the roadmap repo publishes it on GitHub Pages. */
const DEFAULT_FRAMEWORK_MAP_URL = 'https://jozsefkiss90.github.io/roadmap/framework-map.html';
const FRAMEWORK_MAP_URL_ENV = 'AGENTIC_OS_FRAMEWORK_MAP_URL';

/** How many of the most connected clusters the Matrix section shows inline; the full-screen view shows them all. */
const DEFAULT_MATRIX_INLINE_CLUSTERS = 12;
const MATRIX_INLINE_CLUSTERS_ENV = 'AGENTIC_OS_MATRIX_INLINE_CLUSTERS';

export type JarvisSettings = {
  /** The vault name in `obsidian://open?vault=<vault>`. */
  obsidianVault: string;
  /** The published framework map's address, without a fragment. */
  frameworkMapUrl: string;
  /** The Matrix section's inline count: a whole number above 0. */
  matrixInlineClusters: number;
};

/** A whole number above 0 from the environment, or the fallback for anything else. */
function countSetting(env: Env, name: string, fallback: number): number {
  const value = envSetting(env, name) ?? '';
  return /^[1-9][0-9]*$/.test(value) ? Number(value) : fallback;
}

export function jarvisSettings(env: Env = process.env): JarvisSettings {
  if (typeof window !== 'undefined') throw new Error("Jarvis's settings are read on the server; pass them to client components as props.");
  return {
    obsidianVault: envSetting(env, OBSIDIAN_VAULT_ENV) ?? DEFAULT_OBSIDIAN_VAULT,
    frameworkMapUrl: envSetting(env, FRAMEWORK_MAP_URL_ENV) ?? DEFAULT_FRAMEWORK_MAP_URL,
    matrixInlineClusters: countSetting(env, MATRIX_INLINE_CLUSTERS_ENV, DEFAULT_MATRIX_INLINE_CLUSTERS),
  };
}
