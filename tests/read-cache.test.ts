// The read module's cache: what a route builds is kept until the snapshot's
// matrix commit, the vault's file count or its newest modification time moves.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { cachedOnVault } from '@/engine/read';
import { removeTempDirs } from './fixture-roadmap';
import { makeRepo, readNote, writeNote, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

/** A vault with one note, and a counter of how often the cached value was built. */
function setUp() {
  const { snapshotDir, vaultDir } = makeRepo();
  writeNote(vaultDir, 'notes/One.md', '---\ntype: note\ntitle: One\n---\n');
  let builds = 0;
  const read = () => cachedOnVault('test', snapshotDir, vaultDir, () => ++builds);
  return { snapshotDir, vaultDir, read };
}

/** Sets a file's modification time to a moment later than any file of the fixture. */
function touchLater(file: string, secondsAhead: number): void {
  const later = new Date(Date.now() + secondsAhead * 1000);
  fs.utimesSync(file, later, later);
}

describe('the read module cache', () => {
  test('builds once while nothing changes', () => {
    const { read } = setUp();

    expect(read()).toBe(1);
    expect(read()).toBe(1);
  });

  test('builds again when a file is added', () => {
    const { vaultDir, read } = setUp();
    read();

    writeNote(vaultDir, 'notes/Two.md', '---\ntype: note\ntitle: Two\n---\n');

    expect(read()).toBe(2);
  });

  test('builds again when a file is removed', () => {
    const { vaultDir, read } = setUp();
    read();

    fs.rmSync(path.join(vaultDir, 'notes/One.md'));

    expect(read()).toBe(2);
  });

  test('builds again when a file is edited and the count stays', () => {
    const { vaultDir, read } = setUp();
    read();

    writeNote(vaultDir, 'notes/One.md', `${readNote(vaultDir, 'notes/One.md')}Body.\n`);
    touchLater(path.join(vaultDir, 'notes/One.md'), 10);

    expect(read()).toBe(2);
  });

  test("builds again when the snapshot's matrix commit changes", () => {
    const { snapshotDir, read } = setUp();
    read();

    writeSnapshot(snapshotDir);
    const record = path.join(snapshotDir, 'snapshot.json');
    fs.writeFileSync(record, fs.readFileSync(record, 'utf8').replace(/"roadmapCommit": "[0-9a-f]+"/, `"roadmapCommit": "${'f'.repeat(40)}"`));

    expect(read()).toBe(2);
  });

  test('does not keep a value it is told not to keep, so the next read builds again', () => {
    const { snapshotDir, vaultDir } = setUp();
    let builds = 0;
    const read = () => cachedOnVault('refusal', snapshotDir, vaultDir, () => ++builds, (value) => value > 1);

    expect(read()).toBe(1);
    expect(read()).toBe(2);
    expect(read()).toBe(2);
  });

  test('passes over folders whose name starts with a dot, such as Obsidian settings', () => {
    const { vaultDir, read } = setUp();
    read();

    writeNote(vaultDir, '.obsidian/workspace.json', '{}\n');

    expect(read()).toBe(1);
  });
});
