// The knowledge-graph route, called as Next.js calls it: the handler is
// imported and given a request, against a fixture snapshot and vault in a temp
// folder. The fixture is built so each case has one answer.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getGraph } from '@/app/api/graph/route';
import { runCli } from '@/engine/cli';
import { readMoveLog } from '@/engine/read';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { FIXTURE_COMMIT, readNote, row, writeNote } from './fixture-vault';

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirs();
});

function serve(env: Record<string, string>): void {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

async function graph(): Promise<{ status: number; body: any }> {
  const response = await getGraph(new Request('http://localhost/api/graph'));
  return { status: response.status, body: await response.json() };
}

function moved(env: Record<string, string>, ...argv: string[]): void {
  const result = runCli(argv, env);
  if (result.exitCode !== 0) throw new Error(result.stderr);
}

/**
 * Four tools. alpha and beta in cluster 0A of tier T0 both serve need N01
 * (homed in 1A of tier T1), alpha as the best fit; alpha also implements
 * cluster 0B and shares the overlap group `pair` with gamma (1A); delta (0B)
 * has no cross-reference at all.
 */
const ROWS = [
  row({ Needs: 'N01', 'Best fit': 'Yes', 'Implements cluster': '0B', 'Used by': 'Architect, Designer' }),
  row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things', Needs: 'N01', Kind: 'MCP server' }),
  row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A', 'Decision class': 'Optional' }),
  row({ ID: 'delta', Tool: 'Delta', Capability: 'Does delta things', Cluster: 'Hosts', 'Cluster ID': '0B' }),
];

const FREE_IDEA = ['---', 'type: note', 'title: An idea', '---', '', 'It needs [[alpha|the alpha tool]], [[notes/Other]] and [[#Here]].', '', '## Here', ''].join('\n');
const FREE_OTHER = ['---', 'type: note', 'title: Another note', '---', '', 'Nothing links out of here.', ''].join('\n');

/**
 * The fixture vault: beta promoted and then retired as replaced by gamma,
 * gamma promoted; two free notes; a hand link outside gamma's generated block
 * and one inside alpha's.
 */
function fixture(): ReturnType<typeof makeGitVault> {
  const made = makeGitVault({ rows: ROWS, overlaps: { pair: ['alpha', 'gamma'] } });
  const { env, vaultDir } = made;
  moved(env, 'promote', 'beta', '--evidence', 'path:/usr/lib/beta', '--active-declared', 'yes', '--attest', '--', 'beta', '--version');
  moved(env, 'promote', 'gamma', '--evidence', 'path:/usr/lib/gamma', '--attest', '--', 'gamma', '--version');
  moved(env, 'retire', 'beta', '--reason', 'Superseded by gamma', '--replaced-by', 'gamma');
  writeNote(vaultDir, 'notes/Idea.md', FREE_IDEA);
  writeNote(vaultDir, 'notes/Other.md', FREE_OTHER);
  writeNote(vaultDir, 'tools/gamma.md', `${readNote(vaultDir, 'tools/gamma.md')}\nSee [[Idea]].\n`);
  writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('# Alpha', '# Alpha\n\nAlso [[delta]] and [[Other]].'));
  return made;
}

const byId = (items: { id: string }[], id: string) => items.find((item) => item.id === id);

describe('the graph route: nodes', () => {
  test('returns every tier, cluster, tool, need and free note with the fields of its kind', async () => {
    const { env } = fixture();
    serve({ ...env, AGENTIC_OS_TODAY: '2026-12-12' });

    const { status, body } = await graph();

    expect(status).toBe(200);
    expect(body.matrixCommit).toBe(FIXTURE_COMMIT);
    const ids = body.nodes.map((node: { kind: string; id: string }) => `${node.kind}:${node.id}`);
    expect(ids.sort()).toEqual(
      [
        'tier:T0', 'tier:T1', 'cluster:0A', 'cluster:0B', 'cluster:1A',
        'tool:alpha', 'tool:beta', 'tool:gamma', 'tool:delta', 'need:N01', 'note:Idea', 'note:Other',
      ].sort(),
    );
    expect(byId(body.nodes, 'T1')).toEqual({ id: 'T1', kind: 'tier', label: 'Upper', summary: 'The upper tier.', note: 'tiers/T1.md' });
    expect(byId(body.nodes, '0A')).toEqual({
      id: '0A', kind: 'cluster', label: 'Models', tier: 'T0', summary: 'Models', stream: 'OS', roles: ['A', 'D'], note: 'clusters/0A.md',
    });
    expect(byId(body.nodes, 'N01')).toEqual({
      id: 'N01', kind: 'need', label: 'Review', tier: 'T1', cluster: '1A', summary: 'Review', phase: ['P1', 'P2'], note: 'needs/N01.md',
    });
    expect(byId(body.nodes, 'alpha')).toEqual({
      id: 'alpha', kind: 'tool', label: 'Alpha', tier: 'T0', cluster: '0A', summary: 'Does alpha things',
      status: 'catalogued', presence: 'triggered', best_fit: true, decision_class: 'Core v1', roles: ['A', 'D'], days: null,
      note: 'tools/alpha.md',
    });
    expect(byId(body.nodes, 'beta')).toMatchObject({ status: 'retired', presence: 'standing', best_fit: false, days: 10 });
    expect(byId(body.nodes, 'gamma')).toMatchObject({ tier: 'T1', cluster: '1A', status: 'implemented', days: 10, decision_class: 'Optional' });
    expect(byId(body.nodes, 'Idea')).toEqual({ id: 'Idea', kind: 'note', label: 'An idea', summary: 'An idea', note: 'notes/Idea.md' });
  });

  test('keeps membership in a cluster or a tier as fields, never as an edge', async () => {
    serve(fixture().env);

    const { body } = await graph();

    const kinds = new Set(body.edges.map((edge: { kind: string }) => edge.kind));
    expect([...kinds].every((kind) => ['serves', 'overlaps', 'implements', 'home', 'replaces', 'link'].includes(kind as string))).toBe(true);
    const memberships = body.edges.filter(
      (edge: { from: string; to: string }) => (edge.from === 'alpha' && edge.to === '0A') || edge.to === 'T0' || edge.from === '0A',
    );
    expect(memberships).toEqual([]);
    expect(byId(body.nodes, 'delta')).toMatchObject({ tier: 'T0', cluster: '0B' });
  });
});

const edgeKey = (edge: { kind: string; from: string; to: string }) => `${edge.kind} ${edge.from} -> ${edge.to}`;

describe('the graph route: cross-references', () => {
  test('reads all six kinds from the snapshot and the vault, each with its direction and evidence', async () => {
    serve(fixture().env);

    const { body } = await graph();

    expect([...body.edges].sort((a: any, b: any) => edgeKey(a).localeCompare(edgeKey(b)))).toEqual(
      [
        { kind: 'serves', from: 'alpha', to: 'N01', evidence: 'tool-matrix.csv: Needs of alpha', best_fit: true },
        { kind: 'serves', from: 'beta', to: 'N01', evidence: 'tool-matrix.csv: Needs of beta', best_fit: false },
        { kind: 'overlaps', from: 'alpha', to: 'gamma', evidence: 'overlaps.json: group pair', group: 'pair' },
        { kind: 'implements', from: 'alpha', to: '0B', evidence: 'tool-matrix.csv: Implements cluster of alpha' },
        { kind: 'home', from: 'N01', to: '1A', evidence: 'needs.json: home_cluster of N01' },
        { kind: 'replaces', from: 'gamma', to: 'beta', evidence: 'tools/beta.md: replaced_by' },
        { kind: 'link', from: 'Idea', to: 'alpha', evidence: 'notes/Idea.md' },
        { kind: 'link', from: 'Idea', to: 'Other', evidence: 'notes/Idea.md' },
        { kind: 'link', from: 'gamma', to: 'Idea', evidence: 'tools/gamma.md' },
      ].sort((a, b) => edgeKey(a).localeCompare(edgeKey(b))),
    );
  });

  test('makes no edge from a wikilink inside a generated block, and a link edge from one outside it', async () => {
    const { env, vaultDir } = fixture();
    serve(env);
    const inside = (await graph()).body.edges.filter((edge: { from: string }) => edge.from === 'alpha' || edge.from === 'N01' || edge.from === '0A');

    // The same links, moved out of alpha's generated block.
    writeNote(vaultDir, 'tools/alpha.md', `${readNote(vaultDir, 'tools/alpha.md').replace('Also [[delta]] and [[Other]].', '')}\nAlso [[delta]] and [[Other]].\n`);
    const outside = (await graph()).body.edges.filter((edge: { kind: string; from: string }) => edge.kind === 'link' && edge.from === 'alpha');

    expect(inside.filter((edge: { kind: string }) => edge.kind === 'link')).toEqual([]);
    expect(outside).toEqual([
      { kind: 'link', from: 'alpha', to: 'delta', evidence: 'tools/alpha.md' },
      { kind: 'link', from: 'alpha', to: 'Other', evidence: 'tools/alpha.md' },
    ]);
  });

  test('counts the cross-references between two clusters per kind, and between two tiers as their sum', async () => {
    serve(fixture().env);

    const { body } = await graph();

    const none = { serves: 0, overlaps: 0, implements: 0, home: 0, replaces: 0, link: 0 };
    expect(body.clusterRelations).toEqual([
      { a: '0A', b: '0B', counts: { ...none, implements: 1 } },
      { a: '0A', b: '1A', counts: { ...none, serves: 2, overlaps: 1, replaces: 1 } },
    ]);
    expect(body.tierRelations).toEqual([{ a: 'T0', b: 'T1', counts: { ...none, serves: 2, overlaps: 1, replaces: 1 } }]);
  });

  test('counts the tools with no cross-reference as unlinked', async () => {
    const { env, vaultDir } = fixture();
    serve(env);
    const first = await graph();

    // A link from a free note is a cross-reference too.
    writeNote(vaultDir, 'notes/Other.md', `${FREE_OTHER}\nSee [[delta]].\n`);
    const second = await graph();

    expect(first.body.unlinked).toBe(1);
    expect(second.body.unlinked).toBe(0);
  });

  test('gives the day-one catalogue: no moves, every tool catalogued, no free notes, no link and no replaces', async () => {
    const { env, vaultDir } = makeGitVault({ rows: ROWS, overlaps: { pair: ['alpha', 'gamma'] } });
    serve(env);

    const { status, body } = await graph();

    expect(readMoveLog(vaultDir)).toBeNull();
    expect(status).toBe(200);
    expect(body.nodes.filter((node: { kind: string }) => node.kind === 'tool').map((node: { status: string; days: null }) => [node.status, node.days])).toEqual(
      Array(4).fill(['catalogued', null]),
    );
    expect(body.nodes.some((node: { kind: string }) => node.kind === 'note')).toBe(false);
    expect(body.edges.map((edge: { kind: string }) => edge.kind).sort()).toEqual(['home', 'implements', 'overlaps', 'serves', 'serves']);
    expect(body.unlinked).toBe(1);
  });
});

describe('the graph route and what lint reports', () => {
  test('gives each id once: a free note named like a matrix id is left out, and a link resolves to the matrix node', async () => {
    const { env, vaultDir } = fixture();
    writeNote(vaultDir, 'notes/delta.md', ['---', 'type: note', 'title: Not the tool', '---', '', 'See [[gamma]].', ''].join('\n'));
    writeNote(vaultDir, 'notes/Other.md', `${FREE_OTHER}\nSee [[delta]].\n`);
    serve(env);

    const { body } = await graph();

    expect(body.nodes.filter((node: { id: string }) => node.id === 'delta')).toEqual([expect.objectContaining({ kind: 'tool', label: 'Delta' })]);
    expect(body.edges.filter((edge: { from: string; to: string }) => edge.from === 'delta' || edge.to === 'delta')).toEqual([
      { kind: 'link', from: 'Other', to: 'delta', evidence: 'notes/Other.md' },
    ]);
  });

  test('answers when the vocabulary cannot be read, with no presence a kind family would give', async () => {
    const { env } = makeGitVault({ rows: ROWS, raw: { vocabulary: '{"kind": "not a map"}\n' } });
    serve(env);

    const { status, body } = await graph();

    expect(status).toBe(200);
    expect(byId(body.nodes, 'alpha')).toMatchObject({ presence: null });
    expect(byId(body.nodes, 'beta')).toMatchObject({ presence: null });
  });
});

describe('the graph route and its shape', () => {
  test('answers with JSON the graph schema accepts', async () => {
    const { knowledgeGraphSchema } = await import('@/engine/schema/graph');
    serve(fixture().env);

    const { body } = await graph();

    expect(knowledgeGraphSchema.safeParse(body).success).toBe(true);
  });

  test('refuses a snapshot that fails matrix validation, and reads it again once put right', async () => {
    const { env } = makeGitVault({ rows: ROWS });
    const csvFile = path.join(env.AGENTIC_OS_MATRIX_SNAPSHOT_DIR as string, 'tool-matrix.csv');
    const good = fs.readFileSync(csvFile);
    fs.writeFileSync(csvFile, Buffer.concat([good, Buffer.from('broken\n')]));
    serve(env);

    const refused = await graph();
    fs.writeFileSync(csvFile, good);
    const answered = await graph();

    expect(refused.status).toBe(500);
    expect(answered.status).toBe(200);
  });
});

describe('the graph route and the cache', () => {
  test('answers from the read module cache while the matrix commit, file count and newest modification time stay', async () => {
    const { env, vaultDir } = fixture();
    const file = path.join(vaultDir, 'notes/Other.md');
    const moment = new Date('2026-01-01T00:00:00Z');
    for (const name of fs.readdirSync(vaultDir, { recursive: true }) as string[]) {
      const full = path.join(vaultDir, name);
      if (fs.statSync(full).isFile()) fs.utimesSync(full, moment, moment);
    }
    serve(env);
    const first = await graph();

    // An edit the cache cannot see: same file count, same modification time.
    fs.writeFileSync(file, `${FREE_OTHER}\nSee [[delta]].\n`);
    fs.utimesSync(file, moment, moment);
    const cached = await graph();
    // A newer modification time is seen.
    fs.utimesSync(file, new Date('2026-02-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'));
    const rebuilt = await graph();

    expect(cached).toEqual(first);
    expect(rebuilt.body.unlinked).toBe(0);
  });

  test("takes a tool's days from its last move, not from its note's modification time", async () => {
    const { env, vaultDir } = fixture();
    fs.utimesSync(path.join(vaultDir, 'tools/gamma.md'), new Date('2020-01-01T00:00:00Z'), new Date('2020-01-01T00:00:00Z'));
    serve({ ...env, AGENTIC_OS_TODAY: '2026-12-05' });
    const first = await graph();
    vi.stubEnv('AGENTIC_OS_TODAY', '2026-12-09');
    const later = await graph();

    expect(byId(first.body.nodes, 'gamma')).toMatchObject({ days: 3 });
    expect(byId(later.body.nodes, 'gamma')).toMatchObject({ days: 7 });
  });
});

describe('the graph route writes nothing', () => {
  test('leaves the fixture folders as they were, runs no command and calls nothing outside the repo', async () => {
    const { env, repo } = fixture();
    const before = readTree(repo);
    serve(env);
    vi.stubEnv('PATH', makeTempDir('empty-path'));
    vi.stubGlobal('fetch', () => {
      throw new Error('a route called fetch');
    });
    const writes = (['writeFileSync', 'appendFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'mkdirSync', 'copyFileSync', 'writeSync'] as const).map(
      (name) => vi.spyOn(fs, name),
    );

    const answers = [await graph(), await graph()];

    vi.unstubAllGlobals();
    for (const spy of writes) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect(readTree(repo)).toEqual(before);
  });
});

describe('the kind registry', () => {
  test('holds every node and edge kind the route can return, each with label, colour slot, shape, hint, draw order and metrics', async () => {
    const { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY } = await import('@/engine/graph/registry');
    const { CROSS_REFERENCE_KINDS, NODE_KINDS } = await import('@/engine/schema/graph');
    serve(fixture().env);

    const { body } = await graph();

    expect(Object.keys(NODE_KIND_REGISTRY).sort()).toEqual([...NODE_KINDS].sort());
    expect(Object.keys(EDGE_KIND_REGISTRY).sort()).toEqual([...CROSS_REFERENCE_KINDS].sort());
    for (const node of body.nodes) expect(NODE_KIND_REGISTRY).toHaveProperty(node.kind);
    for (const edge of body.edges) expect(EDGE_KIND_REGISTRY).toHaveProperty(edge.kind);
    for (const entry of [...Object.values(NODE_KIND_REGISTRY), ...Object.values(EDGE_KIND_REGISTRY)]) {
      expect(Object.keys(entry).sort()).toEqual(['colourSlot', 'drawOrder', 'hint', 'label', 'metrics', 'shape']);
    }
  });
});

describe('the graph route on the committed snapshot and vault', () => {
  test('answers with a graph the schema accepts: every tool a node, and no link or replaces on day one', async () => {
    const { knowledgeGraphSchema } = await import('@/engine/schema/graph');
    const root = path.resolve(__dirname, '..');
    serve({ AGENTIC_OS_MATRIX_SNAPSHOT_DIR: path.join(root, 'matrix-snapshot'), AGENTIC_OS_VAULT_DIR: path.join(root, 'vault') });

    const { status, body } = await graph();

    expect(status).toBe(200);
    expect(knowledgeGraphSchema.safeParse(body).success).toBe(true);
    const tools = fs.readdirSync(path.join(root, 'vault/tools')).length;
    expect(body.nodes.filter((node: { kind: string }) => node.kind === 'tool')).toHaveLength(tools);
    expect(body.edges.filter((edge: { kind: string }) => edge.kind === 'link' || edge.kind === 'replaces')).toEqual([]);
    expect(body.unlinked).toBeGreaterThan(0);
  });
});
