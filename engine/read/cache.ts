// The read module's cache for what a route builds in memory. A value is kept
// until the snapshot's matrix commit, the vault's file count or the newest
// modification time of its files moves, so a route answers from memory while
// nothing changed and rebuilds on the first request after a command, a pull or
// an edit in Obsidian. Folders whose name starts with a dot, such as Obsidian's
// `.obsidian`, are passed over, as lint passes over them.
//
// Not seen: a file renamed or moved inside the vault with no other change,
// since a rename keeps the count and the file's modification time. No command
// moves a file.
import fs from 'node:fs';
import path from 'node:path';
import { readSnapshotRecord } from './matrix-snapshot';

/** The file count and newest modification time, in nanoseconds, of the vault's files. */
function vaultFiles(vault: string): { count: number; newest: bigint } {
  let count = 0;
  let newest = 0n;
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const child = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) {
        count += 1;
        const { mtimeNs } = fs.statSync(child, { bigint: true });
        if (mtimeNs > newest) newest = mtimeNs;
      }
    }
  };
  if (fs.existsSync(vault)) walk(vault);
  return { count, newest };
}

/** What the cache is keyed on: the matrix commit, the vault's file count and its newest modification time. */
export function vaultStamp(snapshotDir: string, vault: string): string {
  let commit: string;
  try {
    commit = readSnapshotRecord(snapshotDir)?.roadmapCommit ?? 'no snapshot';
  } catch {
    // A record that cannot be read is the builder's to report; it is never cached as good.
    commit = `unreadable ${Date.now()}`;
  }
  const { count, newest } = vaultFiles(vault);
  return `${commit} ${count} ${newest}`;
}

const entries = new Map<string, { stamp: string; value: unknown }>();

/**
 * The value `build` made for this name, snapshot and vault, built again only
 * when the snapshot's matrix commit or the vault's file count or newest
 * modification time has moved since. A value `keep` turns down, such as a
 * refusal, is not kept: the next call builds again.
 */
export function cachedOnVault<T>(
  name: string,
  snapshotDir: string,
  vault: string,
  build: () => T,
  keep: (value: T) => boolean = () => true,
): T {
  const key = `${name}\0${path.resolve(snapshotDir)}\0${path.resolve(vault)}`;
  const stamp = vaultStamp(snapshotDir, vault);
  const kept = entries.get(key);
  if (kept !== undefined && kept.stamp === stamp) return kept.value as T;
  const value = build();
  if (keep(value)) entries.set(key, { stamp, value });
  else entries.delete(key);
  return value;
}
