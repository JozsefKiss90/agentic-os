// The two read-only routes, called as Next.js calls them: the route handlers
// are imported and given a request, against a fixture vault in a temp folder.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getNote } from '@/app/api/notes/[id]/route';
import { GET as getSummary } from '@/app/api/summary/route';
import { runCli } from '@/engine/cli';
import { MATRIX_INPUTS } from '@/engine/read';
import { checkFeatureList } from '@/engine/translate';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { FIXTURE_COMMIT, readNote, row, writeNote } from './fixture-vault';

/** A free note using every construct of the closed feature list. */
const EVERY_CONSTRUCT = [
  '---',
  'type: note',
  'title: Every construct',
  '---',
  '# Every construct',
  '',
  'Text with *emphasis*, **strong**, `a code span`, [a link](https://example.org/) and [[alpha#Use|the alpha tool]], [[0A]], [[alpha#Use]] and [[#Use]].',
  '',
  '## Use',
  '',
  '- a bullet',
  '- [ ] an open task',
  '- [x] a done task',
  '',
  '1. first',
  '2. second',
  '',
  '| Tool | Note |',
  '| ----- | ---- |',
  '| [[alpha\\|Alpha]] | a cell |',
  '',
  '```ts title',
  'const a = 1;',
  '```',
  '',
].join('\n');

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirs();
});

/** Points the routes at the fixture, as the app's environment would. */
function serve(env: Record<string, string>): void {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

async function summary(): Promise<{ status: number; body: any }> {
  const response = await getSummary(new Request('http://localhost/api/summary'));
  return { status: response.status, body: await response.json() };
}

async function note(id: string): Promise<{ status: number; body: any }> {
  const response = await getNote(new Request(`http://localhost/api/notes/${encodeURIComponent(id)}`), { params: { id } });
  return { status: response.status, body: await response.json() };
}

describe('the note route', () => {
  test('returns a note by id: its validated frontmatter, its rendered HTML and its vault path', async () => {
    serve(makeGitVault().env);

    const { status, body } = await note('alpha');

    expect(status).toBe(200);
    expect(body.path).toBe('tools/alpha.md');
    expect(body.frontmatter).toMatchObject({ type: 'tool', id: 'alpha', name: 'Alpha', tier: 'T0', cluster: '0A', status: 'catalogued' });
    expect(body.html).toContain('<h1>Alpha</h1>');
    expect(body.html).toContain('<a data-wikilink-target="0A" data-wikilink-alias="Models">Models</a>');
  });

  test('renders a note with every allowed construct, each wikilink carrying its target id, alias and heading', async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(vaultDir, 'notes/Everything.md', EVERY_CONSTRUCT);
    expect(checkFeatureList(EVERY_CONSTRUCT)).toEqual([]);
    serve(env);

    const { status, body } = await note('Everything');

    expect(status).toBe(200);
    expect(body.path).toBe('notes/Everything.md');
    expect(body.type).toBe('note');
    expect(body.frontmatter).toEqual({ type: 'note', title: 'Every construct' });
    for (const html of [
      '<h1>Every construct</h1>',
      '<h2>Use</h2>',
      '<em>emphasis</em>',
      '<strong>strong</strong>',
      '<code>a code span</code>',
      '<a href="https://example.org/">a link</a>',
      '<a data-wikilink-target="alpha" data-wikilink-alias="the alpha tool" data-wikilink-heading="Use">the alpha tool</a>',
      '<a data-wikilink-target="0A">0A</a>',
      '<a data-wikilink-target="alpha" data-wikilink-heading="Use">',
      '<a data-wikilink-target="" data-wikilink-heading="Use">',
      '<td><a data-wikilink-target="alpha" data-wikilink-alias="Alpha">Alpha</a></td>',
      '<input type="checkbox" disabled>',
      '<input type="checkbox" checked disabled>',
      '<ol>',
      '<pre><code class="language-ts" data-code-meta="title">',
    ]) {
      expect(body.html).toContain(html);
    }
  });

  test('refuses an unknown id with a clear error', async () => {
    serve(makeGitVault().env);

    const { status, body } = await note('nope');

    expect(status).toBe(404);
    expect(body).toEqual({ error: 'The vault has no note with the id nope.' });
  });

  test('refuses a note that fails its schema with the problems, not a partial note', async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued', 'status: implemented\ncolour: red'));
    serve(env);

    const { status, body } = await note('alpha');

    expect(status).toBe(422);
    expect(body).toEqual({
      error: 'The note tools/alpha.md fails its schema.',
      path: 'tools/alpha.md',
      problems: ['an unknown frontmatter key: colour'],
    });
  });

  test('refuses a note whose status lacks the keys it requires', async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued', 'status: retired'));
    serve(env);

    const { status, body } = await note('alpha');

    expect(status).toBe(422);
    expect(body.problems).toEqual(['fails its schema: status retired requires moved_by, moved_on, moved_from, retired_reason']);
    expect(body).not.toHaveProperty('html');
  });

  test("gives the problems lint reports for the note, word for word", async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(
      vaultDir,
      'tools/alpha.md',
      readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued', 'status: shelved\ncolour: red\nshape: round'),
    );
    serve(env);

    const { status, body } = await note('alpha');
    const linted = runCli(['lint'], env);

    expect(status).toBe(422);
    expect(body.problems.length).toBeGreaterThan(2);
    const lintLines = linted.stdout.split('\n').filter((line) => line.startsWith('  tools/alpha.md: '));
    expect(body.problems.map((problem: string) => `  tools/alpha.md: ${problem}`)).toEqual(lintLines);
  });

  test('never answers raw HTML or a link the browser would run: Jarvis draws the html as it comes', async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(
      vaultDir,
      'notes/Hostile.md',
      [
        '---',
        'type: note',
        'title: Hostile',
        '---',
        '<script>alert(1)</script>',
        '',
        'Text <img src="x" onerror="alert(1)"> and <a href="javascript:alert(1)">a raw link</a>.',
        '',
        '[click](javascript:alert\\(1\\)) and [data](data:text/html,hi)',
        '',
      ].join('\n'),
    );
    serve(env);

    const { status, body } = await note('Hostile');

    expect(status).toBe(200);
    expect(body.html).not.toMatch(/<script|<img|onerror|href="(javascript|data):/i);
  });

  test('refuses a note whose frontmatter cannot be read', async () => {
    const { env, vaultDir } = makeGitVault();
    writeNote(vaultDir, 'notes/Loose.md', '# No frontmatter\n');
    serve(env);

    const { status, body } = await note('loose');

    expect(status).toBe(422);
    expect(body.problems).toEqual(['fails its schema: it does not start with frontmatter']);
  });

  test('answers a second request from the read module cache while nothing in the vault moved', async () => {
    const { env, vaultDir } = makeGitVault();
    const file = path.join(vaultDir, 'tools/alpha.md');
    const moment = new Date('2026-01-01T00:00:00Z');
    fs.utimesSync(file, moment, moment);
    serve(env);
    const first = await note('alpha');

    // An edit the cache cannot see: same file count, same modification time.
    fs.writeFileSync(file, readNote(vaultDir, 'tools/alpha.md').replace('# Alpha', '# Changed'));
    fs.utimesSync(file, moment, moment);
    const second = await note('alpha');

    expect(first.body.html).toContain('<h1>Alpha</h1>');
    expect(second).toEqual(first);
  });
});

/** Three tools: alpha and beta in cluster 0A of tier T0, gamma in cluster 1A of tier T1. */
const THREE_TOOLS = [
  row(),
  row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things' }),
  row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A', 'Decision class': 'Optional' }),
];

const counts = (catalogued: number, implemented: number, retired: number) => ({ catalogued, implemented, retired });

function moved(env: Record<string, string>, ...argv: string[]): void {
  const result = runCli(argv, env);
  if (result.exitCode !== 0) throw new Error(result.stderr);
}

describe('the summary route', () => {
  test('counts the statuses for the vault, each tier and each cluster, with the lint grade and the matrix commit', async () => {
    serve(makeGitVault({ rows: THREE_TOOLS }).env);

    const { status, body } = await summary();

    expect(status).toBe(200);
    expect(body).toEqual({
      matrixCommit: FIXTURE_COMMIT,
      counts: counts(3, 0, 0),
      tiers: [
        { id: 'T0', name: 'Lower', counts: counts(2, 0, 0) },
        { id: 'T1', name: 'Upper', counts: counts(1, 0, 0) },
      ],
      clusters: [
        { id: '0A', name: 'Models', tier: 'T0', counts: counts(2, 0, 0) },
        { id: '0B', name: 'Hosts', tier: 'T0', counts: counts(0, 0, 0) },
        { id: '1A', name: 'Skills', tier: 'T1', counts: counts(1, 0, 0) },
      ],
      uncounted: [],
      lint: { grade: 'to do', errors: 0, findings: 0, toDo: 2 },
    });
  });

  test('counts a promote and a retire', async () => {
    const { env } = makeGitVault({ rows: THREE_TOOLS });
    serve(env);
    await summary();

    moved(env, 'promote', 'alpha', '--evidence', 'path:/usr/lib/alpha', '--attest', '--', 'alpha', '--version');
    moved(env, 'promote', 'beta', '--evidence', 'path:/usr/lib/beta', '--attest', '--', 'beta', '--version');
    moved(env, 'retire', 'alpha', '--reason', 'Superseded by beta', '--replaced-by', 'beta');
    const { status, body } = await summary();

    expect(status).toBe(200);
    expect(body.counts).toEqual(counts(1, 1, 1));
    expect(body.tiers).toEqual([
      { id: 'T0', name: 'Lower', counts: counts(0, 1, 1) },
      { id: 'T1', name: 'Upper', counts: counts(1, 0, 0) },
    ]);
    expect(body.clusters[0]).toEqual({ id: '0A', name: 'Models', tier: 'T0', counts: counts(0, 1, 1) });
    expect(body.lint).toEqual({ grade: 'clean', errors: 0, findings: 0, toDo: 0 });
  });

  test('grades an error and leaves a tool note that fails its schema out of the counts, by path', async () => {
    const { env, vaultDir } = makeGitVault({ rows: THREE_TOOLS });
    writeNote(vaultDir, 'tools/beta.md', readNote(vaultDir, 'tools/beta.md').replace('status: catalogued', 'status: implemented'));
    serve(env);

    const { body } = await summary();

    expect(body.counts).toEqual(counts(2, 0, 0));
    expect(body.uncounted).toEqual(['tools/beta.md']);
    expect(body.lint).toMatchObject({ grade: 'error', errors: 1 });
  });
});

describe('the summary route and the cache', () => {
  test('answers a second request from the read module cache while nothing in the vault moved', async () => {
    const { env, vaultDir } = makeGitVault({ rows: THREE_TOOLS });
    const file = path.join(vaultDir, 'tools/gamma.md');
    const moment = new Date('2026-01-01T00:00:00Z');
    fs.utimesSync(file, moment, moment);
    serve(env);
    const first = await summary();

    // An edit the cache cannot see: same file count, same modification time.
    fs.writeFileSync(file, readNote(vaultDir, 'tools/gamma.md').replace('status: catalogued', 'status: implemented'));
    fs.utimesSync(file, moment, moment);
    const second = await summary();

    expect(first.body.counts).toEqual(counts(3, 0, 0));
    expect(second).toEqual(first);
  });

  test('does not keep a refusal: a snapshot put right is read on the next request', async () => {
    const { env } = makeGitVault({ rows: THREE_TOOLS });
    const csvFile = path.join(env.AGENTIC_OS_MATRIX_SNAPSHOT_DIR as string, MATRIX_INPUTS.toolMatrix);
    const good = fs.readFileSync(csvFile);
    fs.writeFileSync(csvFile, Buffer.concat([good, Buffer.from('broken\n')]));
    serve(env);

    const refused = await summary();
    fs.writeFileSync(csvFile, good);
    const answered = await summary();

    expect(refused.status).toBe(500);
    expect(answered.status).toBe(200);
    expect(answered.body.counts).toEqual(counts(3, 0, 0));
  });
});

describe('both routes', () => {
  test('write nothing, run no command and call nothing outside the repo', async () => {
    const { env, repo, vaultDir } = makeGitVault({ rows: THREE_TOOLS });
    moved(env, 'promote', 'alpha', '--evidence', 'path:/usr/lib/alpha', '--attest', '--', 'alpha', '--version');
    writeNote(vaultDir, 'notes/Everything.md', EVERY_CONSTRUCT);
    const before = readTree(repo);
    serve(env);
    // No program can be found, so any command a route started would fail it.
    vi.stubEnv('PATH', makeTempDir('empty-path'));
    vi.stubGlobal('fetch', () => {
      throw new Error('a route called fetch');
    });
    const writes = (['writeFileSync', 'appendFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'mkdirSync', 'copyFileSync', 'writeSync'] as const).map(
      (name) => vi.spyOn(fs, name),
    );

    const answers = [await summary(), await note('alpha'), await note('Everything'), await note('0A'), await note('nope'), await summary()];

    vi.unstubAllGlobals();
    for (const spy of writes) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 404, 200]);
    expect(answers[0]?.body.lint).toEqual({ grade: 'to do', errors: 0, findings: 0, toDo: 1 });
    expect(readTree(repo)).toEqual(before);
  });
});
