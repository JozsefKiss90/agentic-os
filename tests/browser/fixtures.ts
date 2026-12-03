// The two vaults the browser checks serve: the fixture vault, with a tool
// implemented, one retired (three moves over three months) and four free notes (one failing its schema), and the day-one vault generated
// from the same matrix, where every tool is catalogued and every need
// uncovered. Each is built in a temp folder; the caller removes it. The
// fixture vault also serves fixture agent transcripts to the Usage panel; day
// one points it at folders that do not exist.
// The fixture vault's server also reads a fixture brain store (fixture-brain.ts);
// the day-one server sets none.
import path from 'node:path';
import { runCli } from '@/engine/cli';
import { makeTempDir } from '../fixture-roadmap';
import { writeUsageFixture } from '../fixture-usage';
import { makeGitVault } from '../fixture-git-vault';
import { CLUSTERS, NEEDS, makeRepo, readNote, row, writeNote, type FixtureMatrix } from '../fixture-vault';
import { makeBrainStore } from './fixture-brain';
import { FIXTURE_SETTINGS, addFixtureNotes } from './fixture-notes';
import { fixtureSkillsEnv, missingSkillsEnv } from './fixture-skills';

export const FIXTURES = ['vault', 'day-one'] as const;
export type FixtureName = (typeof FIXTURES)[number];

/**
 * Five tools in two tiers. alpha and beta (0A) serve N01, alpha as the best
 * fit; alpha implements 0B and shares the overlap group `pair` with gamma
 * (1A). gamma and epsilon (1A) serve N02, epsilon as the best fit. delta (0B)
 * has no cross-reference.
 */
export const MATRIX: FixtureMatrix = {
  rows: [
    row({ Needs: 'N01', 'Best fit': 'Yes', 'Implements cluster': '0B' }),
    row({ ID: 'beta', Tool: 'Beta', Capability: 'Does beta things', Needs: 'N01', Kind: 'MCP server' }),
    row({ ID: 'gamma', Tool: 'Gamma', Capability: 'Does gamma things', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A', 'Decision class': 'Optional', Needs: 'N02' }),
    row({ ID: 'delta', Tool: 'Delta', Capability: 'Does delta things', Cluster: 'Hosts', 'Cluster ID': '0B' }),
    row({ ID: 'epsilon', Tool: 'Epsilon', Capability: 'Does epsilon things', Tier: 'T1', Cluster: 'Skills', 'Cluster ID': '1A', Needs: 'N02', 'Best fit': 'Yes' }),
  ],
  clusters: CLUSTERS,
  needs: [...NEEDS, { ...NEEDS[0], id: 'N02', label: 'Deploy', home_cluster: '0B' }],
  overlaps: { pair: ['alpha', 'gamma'] },
};

const IDEA = ['---', 'type: note', 'title: An idea', '---', '', 'It needs [[alpha|the alpha tool]].', ''].join('\n');

function run(env: Record<string, string>, ...argv: string[]): void {
  const result = runCli(argv, env);
  if (result.exitCode !== 0) throw new Error(`${argv[0]} failed in the fixture: ${result.stderr}`);
}

/** The machine name the Usage panel shows on both fixtures. */
export const USAGE_MACHINE = 'fixture-machine';

/**
 * The Usage route's sources: the fixture transcripts (tests/fixture-usage.ts)
 * with the fixture vault, and folders that do not exist on day one, so the
 * panel is checked with its source missing. Ollama is asked on a closed
 * loopback port, so it never answers and no real one is reached.
 */
function usageEnv(name: FixtureName): Record<string, string> {
  const root = makeTempDir('usage-browser');
  const sources = name === 'vault' ? writeUsageFixture(root) : { claudeDir: path.join(root, 'no-claude'), codexDir: path.join(root, 'no-codex') };
  return {
    AGENTIC_OS_CLAUDE_PROJECTS_DIR: sources.claudeDir,
    AGENTIC_OS_CODEX_SESSIONS_DIR: sources.codexDir,
    AGENTIC_OS_OLLAMA_URL: 'http://127.0.0.1:9',
    AGENTIC_OS_USAGE_MACHINE: USAGE_MACHINE,
  };
}

/** The environment that points the engine at the named fixture, built in a temp folder. */
export function buildFixture(name: FixtureName): Record<string, string> {
  if (name === 'day-one') {
    const { env } = makeRepo(MATRIX);
    run(env, 'generate');
    // No skills folder on day one, so the catalogue says it is missing (tests/browser/fixture-skills.ts).
    // No brain store: the observatory says it is not configured, whatever the shell running the checks sets.
    return { ...env, ...usageEnv(name), ...missingSkillsEnv(), AGENTIC_OS_BRAIN_STORE: '' };
  }
  const { env, vaultDir } = makeGitVault(MATRIX);
  // beta's promotion is dated two months back, so the Timeline has moves in two months (October and December)
  // with an empty month between them, and in both tiers. gamma's is dated the day before the fixture's today
  // (2026-12-02), when beta is retired, so the Ranking's days differ: gamma 1, beta 0.
  run({ ...env, AGENTIC_OS_TODAY: '2026-10-07' }, 'promote', 'beta', '--evidence', 'path:/usr/lib/beta', '--active-declared', 'yes', '--attest', '--', 'beta', '--version');
  run({ ...env, AGENTIC_OS_TODAY: '2026-12-01' }, 'promote', 'gamma', '--evidence', 'path:/usr/lib/gamma', '--attest', '--', 'gamma', '--version');
  run(env, 'retire', 'beta', '--reason', 'Superseded by gamma', '--replaced-by', 'gamma');
  writeNote(vaultDir, 'notes/Idea.md', IDEA);
  // A hand link outside alpha's generated block, so the free note is linked both ways.
  writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('# Alpha', '# Alpha\n\nSee [[Idea]].'));
  // The opened note's checks (tests/browser/fixture-notes.ts).
  addFixtureNotes(vaultDir);
  // The skills catalogue's fixture folder (tests/browser/fixture-skills.ts) and a fixture brain store.
  return { ...env, ...FIXTURE_SETTINGS, ...usageEnv(name), ...fixtureSkillsEnv(), AGENTIC_OS_BRAIN_STORE: makeBrainStore() };
}
