// Jarvis's settings: the Obsidian vault name "Open in Obsidian" names, and the
// published framework map's address "Show in framework map" opens. Each has
// an environment variable that overrides it. They are read on the server, when
// the page is served (app/page.tsx is rendered per
// request), and handed to the client components as props, so a change takes
// effect on restart without a rebuild. Server-only: in the browser the
// environment is empty and the defaults would be used silently, so reading
// them there throws. (The `server-only` package is not installed, so the guard
// is a runtime check.)

/** Obsidian names a vault after its folder: the repo's vault is `vault/`. */
const DEFAULT_OBSIDIAN_VAULT = 'vault';
const OBSIDIAN_VAULT_ENV = 'AGENTIC_OS_OBSIDIAN_VAULT';

/** The production framework map, as the roadmap repo publishes it on GitHub Pages. */
const DEFAULT_FRAMEWORK_MAP_URL = 'https://jozsefkiss90.github.io/roadmap/framework-map.html';
const FRAMEWORK_MAP_URL_ENV = 'AGENTIC_OS_FRAMEWORK_MAP_URL';

export type JarvisSettings = {
  /** The vault name in `obsidian://open?vault=<vault>`. */
  obsidianVault: string;
  /** The published framework map's address, without a fragment. */
  frameworkMapUrl: string;
};

function setting(env: Readonly<Record<string, string | undefined>>, name: string, fallback: string): string {
  const value = env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
}

export function jarvisSettings(env: Readonly<Record<string, string | undefined>> = process.env): JarvisSettings {
  if (typeof window !== 'undefined') throw new Error("Jarvis's settings are read on the server; pass them to client components as props.");
  return {
    obsidianVault: setting(env, OBSIDIAN_VAULT_ENV, DEFAULT_OBSIDIAN_VAULT),
    frameworkMapUrl: setting(env, FRAMEWORK_MAP_URL_ENV, DEFAULT_FRAMEWORK_MAP_URL),
  };
}
