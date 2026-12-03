// The timeline route, called as Next.js calls it: the handler is imported and
// given a request, against a fixture snapshot and vault in a temp folder. The
// moves are counted per month and stacked by tier, from the move log.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET as getTimeline } from '@/app/api/timeline/route';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { makeRepo, row, writeNote } from './fixture-vault';

afterEach(() => {
  vi.unstubAllEnvs();
  removeTempDirs();
});

function serve(env: Record<string, string>): void {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

async function timeline(): Promise<{ status: number; body: any }> {
  const response = await getTimeline(new Request('http://localhost/api/timeline'));
  return { status: response.status, body: await response.json() };
}

/** alpha and beta in tier T0 (Lower), gamma in tier T1 (Upper). */
const ROWS = [
  row(),
  row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things' }),
  row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A' }),
];

/**
 * Five moves over three months with a month between them that has none: two
 * in September 2026 (alpha in T0, gamma in T1), none in October, three in
 * November (beta twice in T0, gamma in T1). A line that does not read as a
 * move is not counted.
 */
const LOG = [
  '# Move log',
  '',
  '- 2026-09-03 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/usr/bin/alpha`',
  '- 2026-09-28 · [[gamma|Gamma]] · catalogued → implemented · ada · `path:/usr/bin/gamma`',
  '- not a move',
  '- 2026-11-01 · [[beta|Beta]] · catalogued → implemented · ada · `path:/usr/bin/beta`',
  '- 2026-11-15 · [[beta|Beta]] · implemented → retired · ada · `Superseded`',
  '- 2026-11-30 · [[gamma|Gamma]] · implemented → retired · ada · `Not used`',
  '',
].join('\n');

describe('the timeline route', () => {
  test('counts the moves of the log per month, stacked by tier in tier order, with every month from the first move to the last', async () => {
    const { env, vaultDir } = makeGitVault({ rows: ROWS });
    writeNote(vaultDir, 'log.md', LOG);
    serve(env);

    const { status, body } = await timeline();

    expect(status).toBe(200);
    expect(body.tiers).toEqual([
      { id: 'T0', name: 'Lower' },
      { id: 'T1', name: 'Upper' },
    ]);
    expect(body.months).toEqual([
      { month: '2026-09', total: 2, counts: [1, 1] },
      { month: '2026-10', total: 0, counts: [0, 0] },
      { month: '2026-11', total: 3, counts: [2, 1] },
    ]);
    expect(body.moves).toBe(5);
    expect(body.unreadable).toBe(1);
  });

  test('puts a move of a tool the matrix lacks under no tier, so no move goes uncounted', async () => {
    const { env, vaultDir } = makeGitVault({ rows: ROWS });
    writeNote(vaultDir, 'log.md', ['# Move log', '', '- 2026-12-01 · [[ghost|Ghost]] · catalogued → implemented · ada · `x`', ''].join('\n'));
    serve(env);

    const { body } = await timeline();

    expect(body.tiers).toEqual([
      { id: 'T0', name: 'Lower' },
      { id: 'T1', name: 'Upper' },
      { id: null, name: null },
    ]);
    expect(body.months).toEqual([{ month: '2026-12', total: 1, counts: [0, 0, 1] }]);
  });

  test('reads the moves the commands made', async () => {
    const { env } = makeGitVault({ rows: ROWS });
    const promoted = runCli(['promote', 'gamma', '--evidence', 'path:/usr/lib/gamma', '--attest', '--', 'gamma', '--version'], env);
    expect(promoted.exitCode).toBe(0);
    serve(env);

    const { body } = await timeline();

    expect(body.months).toEqual([{ month: '2026-12', total: 1, counts: [0, 1] }]);
  });

  test('on day one the log is empty: no months and no moves, and nothing is written', async () => {
    const { env, vaultDir } = makeRepo({ rows: ROWS });
    expect(runCli(['generate'], env).exitCode).toBe(0);
    serve(env);
    const before = readTree(vaultDir);

    const { status, body } = await timeline();

    expect(status).toBe(200);
    expect(body).toEqual({
      tiers: [
        { id: 'T0', name: 'Lower' },
        { id: 'T1', name: 'Upper' },
      ],
      months: [],
      moves: 0,
      unreadable: 0,
    });
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('refuses a snapshot that cannot be read', async () => {
    const { env, vaultDir } = makeGitVault({ rows: ROWS });
    serve({ ...env, AGENTIC_OS_MATRIX_SNAPSHOT_DIR: `${vaultDir}/nowhere` });

    const { status, body } = await timeline();

    expect(status).toBe(500);
    expect(body.error).toMatch(/matrix snapshot/);
  });
});
