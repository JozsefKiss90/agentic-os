// The brain route, called as Next.js calls it: the handler is imported and
// given a request, against a fixture markdown store in a temp folder. The
// store is a setting with no default, so the route answers "not configured"
// until the environment names one, and "missing" when the named path is not
// there; neither is an error.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getBrain } from '@/app/api/brain/route';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, removeTempDirs } from './fixture-roadmap';

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirs();
});

/** Every entry under `dir` with its kind, size, modification time and content, so any write shows. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const full = path.join(entry.parentPath, entry.name);
    const stat = fs.lstatSync(full);
    const kind = entry.isSymbolicLink() ? `link to ${fs.readlinkSync(full)}` : entry.isDirectory() ? 'folder' : 'file';
    out[path.relative(dir, full)] = `${kind} ${stat.size} ${stat.mtimeMs} ${entry.isFile() ? fs.readFileSync(full, 'latin1') : ''}`;
  }
  return out;
}

async function brain(): Promise<{ status: number; body: any }> {
  const response = await getBrain(new Request('http://localhost/api/brain'));
  return { status: response.status, body: await response.json() };
}

/** Local noon on a day, so the day a file was last changed does not move with the time zone. */
const noon = (day: string) => new Date(`${day}T12:00:00`);

/**
 * Four pages in three folders, with the day each was last changed: two in
 * projects/, one at the root and one in people/. Three wikilinks resolve
 * (alpha to beta, the index to alpha and to people/bob) and one does not. A
 * dot folder and a file that is not markdown are passed over.
 */
function makeStore(): string {
  const store = makeTempDir('brain-store');
  const pages: [string, string, string][] = [
    ['index.md', '# Index\n\nSee [[alpha]] and [[people/bob|Bob]].\n', '2025-06-15'],
    ['projects/alpha.md', '---\ntags: [plan]\n---\n# Alpha project\n\nAlpha links to [[beta]].\n\nSecond paragraph here.\n', '2026-12-01'],
    ['projects/beta.md', '# Beta\n\nBeta text with [[missing-note]].\n', '2026-10-01'],
    ['people/bob.md', 'Bob has no heading.\n', '2026-11-02'],
    ['.hidden/secret.md', '# Secret\n\nNever read.\n', '2026-12-01'],
    ['projects/readme.txt', 'Not markdown.\n', '2026-12-01'],
  ];
  for (const [file, text, day] of pages) {
    const full = path.join(store, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    fs.utimesSync(full, noon(day), noon(day));
  }
  return store;
}

function serveStore(store: string): void {
  vi.stubEnv('AGENTIC_OS_BRAIN_STORE', store);
  vi.stubEnv('AGENTIC_OS_TODAY', '2026-12-02');
}

describe('the brain route', () => {
  test('with no store set, says the store is not configured, and names the setting', async () => {
    vi.stubEnv('AGENTIC_OS_BRAIN_STORE', '');

    const { status, body } = await brain();

    expect(status).toBe(200);
    expect(body).toEqual({ state: 'not-configured', setting: 'AGENTIC_OS_BRAIN_STORE' });
  });

  test('a setting of only spaces is no store, and a store named with spaces round it is read from that folder', async () => {
    vi.stubEnv('AGENTIC_OS_BRAIN_STORE', '   ');
    expect((await brain()).body).toEqual({ state: 'not-configured', setting: 'AGENTIC_OS_BRAIN_STORE' });

    const missing = path.join(makeTempDir('brain'), 'no-such-store');
    vi.stubEnv('AGENTIC_OS_BRAIN_STORE', `  ${missing}  `);
    expect((await brain()).body).toEqual({ state: 'missing', store: missing });
  });

  test('with a store that is not there, says it is missing, and names the path it looked at', async () => {
    const missing = path.join(makeTempDir('brain'), 'no-such-store');
    vi.stubEnv('AGENTIC_OS_BRAIN_STORE', missing);

    const { status, body } = await brain();

    expect(status).toBe(200);
    expect(body).toEqual({ state: 'missing', store: missing });
  });

  test("draws the store's radial: its folders by page count, its pages with their chunks, words, links, age and context health, and the wikilinks between them", async () => {
    const store = makeStore();
    serveStore(store);

    const { status, body } = await brain();

    expect(status).toBe(200);
    expect(body.state).toBe('read');
    expect(body.store).toBe(store);
    expect(body.totalPages).toBe(4);
    expect(body.totalChunks).toBe(4);
    expect(body.wikilinks).toBe(3);
    // Folders by page count, ties by name; a page at the root is in "(root)".
    expect(body.clusters).toEqual([
      { key: 'projects', name: 'projects', pages: 2 },
      { key: '(root)', name: '(root)', pages: 1 },
      { key: 'people', name: 'people', pages: 1 },
    ]);
    expect(body.pages).toEqual([
      { c: 0, t: 'alpha.md', title: 'Alpha project', chunks: 1, words: 7, days: 1, year: 2026, excerpt: 'Alpha links to beta. Second paragraph here.', links: 2, chunkWords: [10], health: 58 },
      { c: 0, t: 'beta.md', title: 'Beta', chunks: 1, words: 4, days: 62, year: 2026, excerpt: 'Beta text with missing-note.', links: 1, chunkWords: [6], health: 48 },
      { c: 1, t: 'index.md', title: 'Index', chunks: 1, words: 4, days: 535, year: 2025, excerpt: 'See alpha and bob.', links: 2, chunkWords: [6], health: 22 },
      { c: 2, t: 'bob.md', title: 'bob', chunks: 1, words: 4, days: 30, year: 2026, excerpt: 'Bob has no heading.', links: 1, chunkWords: [4], health: 52 },
    ]);
    // Pairs of indexes into pages: alpha and beta, the index and alpha, the index and bob.
    expect(body.links).toEqual([
      [0, 1],
      [2, 0],
      [2, 3],
    ]);
    expect(body.freshPct).toBe(50);
    expect(body.stalePct).toBe(25);
    expect(body.years).toEqual([
      { year: 2025, count: 1 },
      { year: 2026, count: 3 },
    ]);
  });

  test('reads the store and writes nothing: the store is the same before and after', async () => {
    const store = makeStore();
    serveStore(store);
    const before = snapshot(store);

    await brain();
    await brain();

    expect(snapshot(store)).toEqual(before);
  });

  test('follows no link out of the store: a linked page or folder outside it is not read', async () => {
    const store = makeStore();
    const outside = makeTempDir('brain-outside');
    fs.writeFileSync(path.join(outside, 'private.md'), '# Private\n\nOutside the store.\n');
    fs.symlinkSync(path.join(outside, 'private.md'), path.join(store, 'projects', 'linked.md'));
    fs.symlinkSync(outside, path.join(store, 'elsewhere'));
    serveStore(store);

    const { body } = await brain();

    expect(body.totalPages).toBe(4);
    expect(body.pages.map((p: { title: string }) => p.title)).not.toContain('Private');
    expect(body.clusters.map((c: { name: string }) => c.name)).not.toContain('elsewhere');
  });

  test('reads a store reached through a link, since the setting names it', async () => {
    const store = makeStore();
    const link = path.join(makeTempDir('brain-link'), 'store');
    fs.symlinkSync(store, link);
    serveStore(link);

    const { body } = await brain();

    expect(body.state).toBe('read');
    expect(body.store).toBe(link);
    expect(body.totalPages).toBe(4);
  });

  test('with a store that holds no markdown, says it is empty', async () => {
    const store = makeTempDir('brain-empty');
    fs.writeFileSync(path.join(store, 'readme.txt'), 'Not markdown.\n');
    serveStore(store);

    const { status, body } = await brain();

    expect(status).toBe(200);
    expect(body).toEqual({ state: 'empty', store });
  });

  test('with a file where the store should be, says the store is missing', async () => {
    const file = path.join(makeTempDir('brain-file'), 'store.md');
    fs.writeFileSync(file, '# Not a folder\n');
    serveStore(file);

    const { body } = await brain();

    expect(body).toEqual({ state: 'missing', store: file });
  });

  test('takes a relative store from the working folder', async () => {
    const store = makeStore();
    serveStore(path.relative(process.cwd(), store));

    const { body } = await brain();

    expect(body.store).toBe(store);
    expect(body.totalPages).toBe(4);
  });
});
