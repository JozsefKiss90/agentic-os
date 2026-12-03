// The brain route's answer: the radial of the one markdown store the setting
// names (engine/brain/settings.ts). It reads the store and never writes, runs
// a command or calls anything that acts. A store that is not configured, is
// not there or holds no markdown is an answer that says so, not an error. It
// is built on each request; the page polls it on focus and every minute.
import { buildRadial, type BrainRadial } from '../brain/radial';
import { readStorePages, storeIsFolder } from '../read/brain-store';
import { BRAIN_STORE_ENV, brainStoreDir } from '../brain/settings';
import type { Env } from '../core/command-result';
import { today } from '../core/today';
import type { RouteAnswer } from './answer';

export type BrainAnswer =
  /** No store is set: `setting` names the environment variable that sets one. */
  | { state: 'not-configured'; setting: string }
  /** The store set is not a folder that can be read. */
  | { state: 'missing'; store: string }
  /** The store is a folder with no markdown page in it. */
  | { state: 'empty'; store: string }
  | ({ state: 'read'; store: string } & BrainRadial);

export function brainAnswer(env: Env = process.env): RouteAnswer<BrainAnswer> {
  const store = brainStoreDir(env);
  if (store === null) return { status: 200, body: { state: 'not-configured', setting: BRAIN_STORE_ENV } };
  if (!storeIsFolder(store)) return { status: 200, body: { state: 'missing', store } };
  const day = today(env);
  if (typeof day !== 'string') return { status: 500, body: { error: day.problem } };
  const pages = readStorePages(store);
  if (pages.length === 0) return { status: 200, body: { state: 'empty', store } };
  return { status: 200, body: { state: 'read', store, ...buildRadial(pages, day) } };
}
