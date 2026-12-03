// How a setting is read from the environment: the routes' source paths (the
// Usage route's sources, the skills folder, the brain store), read on every
// request, and the page's settings (components/g/jarvis/settings.ts), read
// when the page is served. A blank value is no value, so the default holds.
import type { Env } from './command-result';

/** The value of the environment variable `name`, trimmed; null when it is unset or blank. */
export function envSetting(env: Env, name: string): string | null {
  const value = env[name]?.trim();
  return value !== undefined && value.length > 0 ? value : null;
}
