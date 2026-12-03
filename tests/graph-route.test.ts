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

/** The metrics every node carries, whatever their values; the metrics tests check the values. */
const METRICS = { degree: expect.any(Number), authority: expect.any(Number), betweenness: expect.any(Number), articulation: expect.any(Boolean) };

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
    expect(byId(body.nodes, 'T1')).toEqual({ id: 'T1', kind: 'tier', label: 'Upper', summary: 'The upper tier.', note: 'tiers/T1.md', ...METRICS });
    expect(byId(body.nodes, '0A')).toEqual({
      id: '0A', kind: 'cluster', label: 'Models', tier: 'T0', summary: 'Models', stream: 'OS', roles: ['A', 'D'], note: 'clusters/0A.md', ...METRICS,
    });
    expect(byId(body.nodes, 'N01')).toEqual({
      id: 'N01', kind: 'need', label: 'Review', tier: 'T1', cluster: '1A', summary: 'Review', phase: ['P1', 'P2'], note: 'needs/N01.md', ...METRICS,
    });
    expect(byId(body.nodes, 'alpha')).toEqual({
      id: 'alpha', kind: 'tool', label: 'Alpha', tier: 'T0', cluster: '0A', summary: 'Does alpha things',
      status: 'catalogued', presence: 'triggered', best_fit: true, decision_class: 'Core v1', roles: ['A', 'D'], days: null,
      note: 'tools/alpha.md', ...METRICS,
    });
    expect(byId(body.nodes, 'beta')).toMatchObject({ status: 'retired', presence: 'standing', best_fit: false, days: 10 });
    expect(byId(body.nodes, 'gamma')).toMatchObject({ tier: 'T1', cluster: '1A', status: 'implemented', days: 10, decision_class: 'Optional' });
    expect(byId(body.nodes, 'Idea')).toEqual({ id: 'Idea', kind: 'note', label: 'An idea', summary: 'An idea', note: 'notes/Idea.md', ...METRICS });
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
  test('holds every node and edge kind the route can return, each with label, colour slot, shape, hint, draw order, metrics and whether it is drawn by default', async () => {
    const { EDGE_KIND_REGISTRY, NODE_KIND_REGISTRY } = await import('@/engine/graph/registry');
    const { EDGE_KINDS, NODE_KINDS } = await import('@/engine/schema/graph');
    serve(fixture().env);

    const { body } = await graph();

    expect(Object.keys(NODE_KIND_REGISTRY).sort()).toEqual([...NODE_KINDS].sort());
    expect(Object.keys(EDGE_KIND_REGISTRY).sort()).toEqual([...EDGE_KINDS].sort());
    for (const node of body.nodes) expect(NODE_KIND_REGISTRY).toHaveProperty(node.kind);
    for (const edge of [...body.edges, ...body.similar]) expect(EDGE_KIND_REGISTRY).toHaveProperty(edge.kind);
    for (const entry of [...Object.values(NODE_KIND_REGISTRY), ...Object.values(EDGE_KIND_REGISTRY)]) {
      expect(Object.keys(entry).sort()).toEqual(['colourSlot', 'drawOrder', 'drawn', 'hint', 'label', 'metrics', 'shape']);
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
    // Day one: every need of the framework is uncovered, and the first finding lists them all.
    const needs = body.nodes.filter((node: { kind: string }) => node.kind === 'need').map((node: { id: string }) => [node.id]);
    expect(body.stackFindings[0]).toMatchObject({ rule: 'uncovered-need', severity: 'high' });
    expect(body.stackFindings[0].targets.map((target: { ids: string[] }) => target.ids)).toEqual(needs.sort());
  });
});

const need = (id: string, home: string) => ({
  id, label: `Need ${id}`, domain: 'Engineering roles', phase: 'P1', verdict: 'Adopt',
  lead_role: 'A', home_cluster: home, approach: 'Do it.', gap: 'None.', source: 'S1',
});

function promoted(env: Record<string, string>, ...ids: string[]): void {
  for (const id of ids) moved(env, 'promote', id, '--evidence', `path:/usr/lib/${id}`, '--attest', '--', id, '--version');
}

const metricsOf = (nodes: { id: string; degree: number; authority: number; betweenness: number; articulation: boolean }[]) =>
  Object.fromEntries(nodes.map((node) => [node.id, { degree: node.degree, authority: node.authority, betweenness: node.betweenness, articulation: node.articulation }]));

/**
 * The metrics fixture. N01 (home 1A) is served by alpha, beta and gamma, and
 * alpha shares the overlap group `pair` with delta. Tiers enter no metric, so
 * the graph is the eight nodes 0A, 0B, 1A, N01, alpha, beta, gamma, delta:
 *
 *     0A   0B        1A          beta
 *                     \         /
 *                      N01 ---- gamma
 *                       |
 *                     alpha --- delta
 *
 * Worked by hand, with d = 0.85 and n = 8:
 *
 * Betweenness, each pair once. Every path between the four sides of N01
 * ({1A}, {beta}, {gamma}, {alpha, delta}) passes through it: 1+1+2+1+2+2 = 9.
 * Every path from delta to N01, 1A, beta and gamma passes through alpha: 4.
 * Every other node is on no shortest path: 0.
 *
 * Articulation points: removing N01 splits off 1A, beta, gamma and alpha;
 * removing alpha splits off delta. No other removal splits a component.
 *
 * Authority (PageRank with the dangling mass of 0A and 0B spread evenly). Let
 * z be 0A and 0B, x each of 1A, beta and gamma, y N01, a alpha and e delta, and
 * b = 0.15/8 + 0.85·2z/8 what every node receives from the teleport and the
 * dangling mass. Then z = b, so z = (3/160)/(1 - 17/80) = 1/42; and
 *   x = b + 0.85·y/4,  e = b + 0.85·a/2,
 *   a = b + 0.85·(y/4 + e),  y = b + 0.85·(3x + a/2).
 * Solving: y = 217160/604247 ≈ 0.359389, a = 48820/258963 ≈ 0.188521,
 * e = 62800/604247 ≈ 0.103931, x = 181600/1812741 ≈ 0.100180, z ≈ 0.023810;
 * they sum to 1. Sixty power iterations come within 1e-5 of these.
 */
function metricsFixture(): ReturnType<typeof makeGitVault> {
  return makeGitVault({
    rows: [
      row({ Needs: 'N01' }),
      row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things', Needs: 'N01' }),
      row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things', Needs: 'N01', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A' }),
      row({ ID: 'delta', Tool: 'Delta', Capability: 'Does delta things', Cluster: 'Hosts', 'Cluster ID': '0B' }),
    ],
    overlaps: { pair: ['alpha', 'delta'] },
  });
}

describe('the graph route: metrics', () => {
  test('gives each node its authority, betweenness and whether it is an articulation point, as worked out by hand', async () => {
    serve(metricsFixture().env);

    const { body } = await graph();

    const metrics = metricsOf(body.nodes);
    const expected: Record<string, [number, number, boolean]> = {
      '0A': [1 / 42, 0, false],
      '0B': [1 / 42, 0, false],
      '1A': [181600 / 1812741, 0, false],
      N01: [217160 / 604247, 9, true],
      alpha: [48820 / 258963, 4, true],
      beta: [181600 / 1812741, 0, false],
      gamma: [181600 / 1812741, 0, false],
      delta: [62800 / 604247, 0, false],
      // A tier enters no metric.
      T0: [0, 0, false],
      T1: [0, 0, false],
    };
    expect(Object.keys(metrics).sort()).toEqual(Object.keys(expected).sort());
    for (const [id, [authority, betweenness, articulation]] of Object.entries(expected)) {
      expect(metrics[id]?.authority, id).toBeCloseTo(authority, 4);
      expect(metrics[id]?.betweenness, id).toBe(betweenness);
      expect(metrics[id]?.articulation, id).toBe(articulation);
    }
  });

  test('gives each node its degree: the other nodes it shares a cross-reference with, each once, loops and similar pairs left out', async () => {
    const { env, vaultDir } = metricsFixture();
    // A hand link from alpha to delta, which already share the overlap group, and one from alpha to itself.
    writeNote(vaultDir, 'tools/alpha.md', `${readNote(vaultDir, 'tools/alpha.md')}\nSee [[delta]] and [[alpha]].\n`);
    serve(env);

    const { body } = await graph();

    const degrees = Object.fromEntries(body.nodes.map((node: { id: string; degree: number }) => [node.id, node.degree]));
    expect(degrees).toEqual({ '0A': 0, '0B': 0, '1A': 1, N01: 4, alpha: 2, beta: 1, gamma: 1, delta: 1, T0: 0, T1: 0 });
    expect(body.edges.filter((edge: { kind: string; from: string; to: string }) => edge.kind === 'link' && edge.from === 'alpha' && edge.to === 'delta')).toHaveLength(1);
  });

  test('takes no similar pair into the metrics', async () => {
    const { env } = makeGitVault({
      rows: [
        row({ Capability: 'Crawls websites into clean markdown for agents' }),
        row({ ID: 'beta', Tool: 'Beta', Capability: 'Crawls websites into clean markdown for coding agents' }),
        row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things' }),
        row({ ID: 'delta', Tool: 'Delta', Capability: 'Does delta things' }),
        // Five sentences at least, or FounderOS's TF-IDF drops the shared terms as common to the corpus.
        row({ ID: 'epsilon', Tool: 'Epsilon', Capability: 'Does epsilon things' }),
      ],
    });
    serve(env);

    const { body } = await graph();

    expect(body.similar.map((pair: { from: string; to: string }) => [pair.from, pair.to])).toEqual([['alpha', 'beta']]);
    const metrics = metricsOf(body.nodes);
    expect(metrics.alpha).toMatchObject({ betweenness: 0, articulation: false });
    expect(metrics.alpha?.degree).toBe(metrics.gamma?.degree);
    expect(metrics.alpha?.authority).toBeCloseTo(metrics.gamma?.authority ?? -1, 10);
  });

  test('keeps the metrics after a promote, while the findings change', async () => {
    const { env } = metricsFixture();
    serve(env);
    const before = await graph();

    promoted(env, 'alpha');
    const after = await graph();

    expect(metricsOf(after.body.nodes)).toEqual(metricsOf(before.body.nodes));
    const rules = (body: any) => body.stackFindings.map((finding: { rule: string; targets: { ids: string[] }[] }) => [finding.rule, finding.targets.map((target) => target.ids)]);
    expect(rules(before.body)).toContainEqual(['uncovered-need', [['N01']]]);
    expect(rules(after.body)).not.toContainEqual(expect.arrayContaining(['uncovered-need']));
    expect(rules(after.body)).toContainEqual(['single-tool-need', [['N01']]]);
  });
});

/**
 * The findings fixture: every rule holds once. alpha, beta and gamma are
 * implemented; delta, epsilon and zeta are catalogued.
 *
 * - N01 (home 1A) is served by alpha alone: a single-tool need.
 * - N02 (home 1A) is served by beta and gamma: covered twice, no finding.
 * - N03 (home 0B) is served by delta, which is catalogued: uncovered.
 * - The group `pair` holds beta and gamma, both implemented: running duplicates.
 *   The group `loose` holds alpha and delta, one implemented: no finding.
 * - beta and gamma say nearly the same (similarity 0.81), but share `pair`: no
 *   possible overlap.
 *   epsilon and zeta say nearly the same and share no group: a possible overlap.
 *   Their five shared terms are in two of the six sentences and their last word
 *   in one, so each vector weighs five terms ln 3 and one ln 6, and the cosine
 *   is 5 ln²3 / (5 ln²3 + ln²6) ≈ 0.653, above the 0.62 of the finding.
 * - The cross-references make one path, 0B - N03 - delta - alpha - N01 - 1A - N02,
 *   with beta and gamma a triangle on N02; 0A, epsilon and zeta stand alone.
 *   Each inner node of the path is an articulation point, its betweenness the
 *   nodes on one side times the nodes on the other: N03 1×7 = 7, delta 2×6 = 12,
 *   alpha 3×5 = 15, N01 4×4 = 16, 1A 5×3 = 15, N02 6×2 = 12.
 */
function findingsFixture(): ReturnType<typeof makeGitVault> {
  const made = makeGitVault({
    rows: [
      row({ Needs: 'N01' }),
      row({ ID: 'beta', Tool: 'Beta', Capability: 'Crawls websites into clean markdown for agents', Needs: 'N02' }),
      row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Crawls websites into clean markdown for coding agents', Needs: 'N02', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A' }),
      row({ ID: 'delta', Tool: 'Delta', Capability: 'Does delta things', Needs: 'N03', Cluster: 'Hosts', 'Cluster ID': '0B' }),
      row({ ID: 'epsilon', Tool: 'Epsilon', Capability: 'Renders charts from tabular spreadsheet data quickly', Cluster: 'Hosts', 'Cluster ID': '0B' }),
      row({ ID: 'zeta', Tool: 'Zeta', Capability: 'Renders charts from tabular spreadsheet data offline', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A' }),
    ],
    needs: [need('N01', '1A'), need('N02', '1A'), need('N03', '0B')],
    overlaps: { pair: ['beta', 'gamma'], loose: ['alpha', 'delta'] },
  });
  promoted(made.env, 'alpha', 'beta', 'gamma');
  return made;
}

describe('the graph route: stack findings', () => {
  test('gives each of the five findings with its targets, severity and fix, sorted by severity and then by number of targets', async () => {
    serve(findingsFixture().env);

    const { body } = await graph();

    expect(body.stackFindings.map((finding: { rule: string; severity: string; fixedBy: string[]; targets: { ids: string[] }[] }) => ({
      rule: finding.rule, severity: finding.severity, fixedBy: finding.fixedBy, targets: finding.targets.map((target) => target.ids),
    }))).toEqual([
      { rule: 'uncovered-need', severity: 'high', fixedBy: ['promote', 'matrix'], targets: [['N03']] },
      { rule: 'single-tool-need', severity: 'medium', fixedBy: ['promote'], targets: [['N01']] },
      { rule: 'running-duplicates', severity: 'medium', fixedBy: ['retire'], targets: [['beta', 'gamma']] },
      { rule: 'bridge', severity: 'low', fixedBy: ['matrix'], targets: [['N01'], ['1A'], ['alpha'], ['N02'], ['delta'], ['N03']] },
      { rule: 'possible-overlap', severity: 'low', fixedBy: ['matrix'], targets: [['epsilon', 'zeta']] },
    ]);
    for (const finding of body.stackFindings) {
      expect(finding.fix.length, finding.rule).toBeGreaterThan(0);
      for (const target of finding.targets) expect(target.evidence.length, finding.rule).toBeGreaterThan(0);
    }
    expect(body.stackFindings[0].targets[0].evidence).toBe('served by no implemented tool');
    expect(body.stackFindings[1].targets[0].evidence).toBe('served by alpha alone');
    expect(body.stackFindings[2].targets[0].evidence).toBe('overlap group pair');
    expect(body.stackFindings[3].targets[0].evidence).toBe('betweenness 16');
    expect(body.stackFindings[4].targets[0].evidence).toBe('similarity 0.65: charts, data, renders, spreadsheet, tabular');
  });

  test('returns the similar pairs apart from the cross-references, off in the drawing, the pair in a shared group included', async () => {
    const { EDGE_KIND_REGISTRY } = await import('@/engine/graph/registry');
    serve(findingsFixture().env);

    const { body } = await graph();

    expect(body.similar.map((pair: { from: string; to: string }) => `${pair.from} ${pair.to}`).sort()).toEqual(['beta gamma', 'epsilon zeta']);
    for (const pair of body.similar) {
      expect(pair.kind).toBe('similar');
      expect(pair.weight).toBeGreaterThan(0.62);
      expect(pair.evidence).toMatch(/^capability sentences share: /);
    }
    expect(body.edges.some((edge: { kind: string }) => edge.kind === 'similar')).toBe(false);
    expect(EDGE_KIND_REGISTRY.similar).toMatchObject({ metrics: false, drawn: false });
    expect(Object.values(EDGE_KIND_REGISTRY).filter((entry) => !entry.drawn)).toEqual([EDGE_KIND_REGISTRY.similar]);
    // A similar pair counts in no cluster relation: epsilon (0B) and zeta (1A) have none.
    expect(body.clusterRelations.find((relation: { a: string; b: string }) => relation.a === '0B' && relation.b === '1A')).toBeUndefined();
  });

  test('gives no finding whose rule does not hold', async () => {
    // N01 is served by two implemented tools that share no group, say different
    // things and, with 1A, make a cycle: no rule holds.
    const { env } = makeGitVault({
      rows: [
        row({ Needs: 'N01', 'Implements cluster': '1A' }),
        row({ ID: 'beta', Tool: 'Beta', Capability: 'Something else entirely', Needs: 'N01', 'Implements cluster': '1A' }),
      ],
    });
    promoted(env, 'alpha', 'beta');
    serve(env);

    const { body } = await graph();

    expect(body.stackFindings).toEqual([]);
    expect(body.nodes.filter((node: { articulation: boolean }) => node.articulation)).toEqual([]);
  });

  test('lists twelve bridges at most, the articulation points of highest betweenness, ties in id order', async () => {
    // Fifteen tools in a chain of overlap groups: t02 to t14 are articulation
    // points, ti with betweenness (i - 1)(15 - i). t02 and t14 tie at 13 for the last place.
    const ids = Array.from({ length: 15 }, (_, i) => `t${String(i + 1).padStart(2, '0')}`);
    const { env } = makeGitVault({
      rows: ids.map((id) => row({ ID: id, Tool: id.toUpperCase(), Capability: `Does ${id} things` })),
      overlaps: Object.fromEntries(ids.slice(1).map((id, i) => [`g${id}`, [ids[i], id]])),
    });
    serve(env);

    const { body } = await graph();

    const bridge = body.stackFindings.find((finding: { rule: string }) => finding.rule === 'bridge');
    expect(body.nodes.filter((node: { articulation: boolean }) => node.articulation)).toHaveLength(13);
    expect(bridge.targets.map((target: { ids: string[]; evidence: string }) => `${target.ids[0]} ${target.evidence}`)).toEqual([
      't08 betweenness 49', 't07 betweenness 48', 't09 betweenness 48', 't06 betweenness 45', 't10 betweenness 45',
      't05 betweenness 40', 't11 betweenness 40', 't04 betweenness 33', 't12 betweenness 33', 't03 betweenness 24',
      't13 betweenness 24', 't02 betweenness 13',
    ]);
  });

  test('on day one lists every need as uncovered, and nothing that needs an implemented tool', async () => {
    const { env, vaultDir } = makeGitVault({
      rows: [row({ Needs: 'N01' }), row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things', Needs: 'N02' })],
      needs: [need('N01', '1A'), need('N02', '0B'), need('N03', '0A')],
      overlaps: { pair: ['alpha', 'beta'] },
    });
    serve(env);

    const { body } = await graph();

    expect(readMoveLog(vaultDir)).toBeNull();
    expect(body.stackFindings[0]).toMatchObject({ rule: 'uncovered-need', severity: 'high' });
    expect(body.stackFindings[0].targets.map((target: { ids: string[] }) => target.ids)).toEqual([['N01'], ['N02'], ['N03']]);
    const rules = body.stackFindings.map((finding: { rule: string }) => finding.rule);
    expect(rules).not.toContain('single-tool-need');
    expect(rules).not.toContain('running-duplicates');
  });

  test('keeps a similar pair below 0.62 as similar, but gives it no possible-overlap finding', async () => {
    // alpha and beta share four of their terms: cosine 4 ln²3 / √((4 ln²3 + ln²6)(4 ln²3 + 2 ln²6)) ≈ 0.51.
    const { env } = makeGitVault({
      rows: [
        row({ Capability: 'Crawls websites into clean markdown for agents' }),
        row({ ID: 'beta', Tool: 'Beta', Capability: 'Crawls web pages into clean markdown for agents' }),
        ...['gamma', 'delta', 'epsilon', 'zeta'].map((id) => row({ ID: id, Tool: id.toUpperCase(), Capability: `Does ${id} things` })),
      ],
    });
    serve(env);

    const { body } = await graph();

    expect(body.similar).toHaveLength(1);
    expect(body.similar[0]).toMatchObject({ from: 'alpha', to: 'beta' });
    expect(body.similar[0].weight).toBeGreaterThan(0.34);
    expect(body.similar[0].weight).toBeLessThan(0.62);
    expect(body.stackFindings.map((finding: { rule: string }) => finding.rule)).not.toContain('possible-overlap');
  });

  test('gives the same similar pairs and evidence whatever the order of the matrix rows', async () => {
    // epsilon and zeta share five terms of equal weight, written in a different order.
    const rows = [
      row({ ID: 'epsilon', Tool: 'Epsilon', Capability: 'Renders charts from tabular spreadsheet data quickly' }),
      row({ ID: 'zeta', Tool: 'Zeta', Capability: 'Spreadsheet data tabular charts renders offline' }),
      ...['alpha', 'beta', 'gamma', 'delta'].map((id) => row({ ID: id, Tool: id.toUpperCase(), Capability: `Does ${id} things` })),
    ];
    serve(makeGitVault({ rows }).env);
    const forward = await graph();
    serve(makeGitVault({ rows: [...rows].reverse() }).env);
    const backward = await graph();

    expect(forward.body.similar).toHaveLength(1);
    expect(forward.body.similar[0].evidence).toBe('capability sentences share: charts, data, renders, spreadsheet, tabular');
    expect(backward.body.similar).toEqual(forward.body.similar);
  });
});
