// The brain observatory's one setting: which markdown store it reads. Which
// store that should be (the vault, the operator's memory, something else) has
// not been settled, so the setting has no default: until the environment
// variable names a folder, the brain route says the store is not configured.
// A relative path is taken from the working folder, as the vault's is.
import path from 'node:path';
import type { Env } from '../core/command-result';
import { envSetting } from '../core/setting';

export const BRAIN_STORE_ENV = 'AGENTIC_OS_BRAIN_STORE';

/** The configured store as an absolute path, or null when none is set. */
export function brainStoreDir(env: Env = process.env): string | null {
  const chosen = envSetting(env, BRAIN_STORE_ENV);
  return chosen === null ? null : path.resolve(chosen);
}
