// generate writes a note for every cluster, tier and need, and the index.
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { CLUSTERS, FIXTURE_COMMIT, makeRepo, readNote, row, writeNote, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

function generate(env: Record<string, string>, ...args: string[]) {
  return runCli(['generate', ...args], env);
}

const ALPHA = row({ Needs: 'N01', 'Best fit': 'Yes' });
const BETA = row({ ID: 'beta', Tool: 'Beta', Cluster: 'Hosts', 'Cluster ID': '0B', Needs: 'N01' });
const GAMMA = row({ ID: 'gamma', Tool: 'Gamma' });

describe('generate, for the places of the framework', () => {
  test('writes a cluster note that links its tier and lists its tools as wikilinks, in id order', () => {
    const { vaultDir, env } = makeRepo({ rows: [GAMMA, ALPHA, BETA] });

    const result = generate(env);

    expect(result.stderr).toBe('');
    expect(readNote(vaultDir, 'clusters/0A.md')).toBe(`---
type: cluster
id: 0A
name: Models
aliases:
  - Models
tier: T0
---

<!-- generated:start -->

# Models

Tier: [[T0|Lower]]

## Tools

- [[alpha|Alpha]]
- [[gamma|Gamma]]

<!-- generated:end -->
`);
  });

  test('writes a tier note that lists its clusters as wikilinks, and says so when it has none', () => {
    const { vaultDir, env } = makeRepo({
      rows: [ALPHA],
      clusters: { tiers: [...CLUSTERS.tiers, { id: 'T2', label: 'Empty', description: '' }], clusters: CLUSTERS.clusters },
    });

    generate(env);

    expect(readNote(vaultDir, 'tiers/T0.md')).toBe(`---
type: tier
id: T0
name: Lower
aliases:
  - Lower
---

<!-- generated:start -->

# Lower

## Clusters

- [[0A|Models]]
- [[0B|Hosts]]

<!-- generated:end -->
`);
    expect(readNote(vaultDir, 'tiers/T2.md')).toContain('\n# Empty\n\n## Clusters\n\nNo cluster of the matrix is in this tier.\n');
  });

  test("gives a tool note's block wikilinks to its tier, cluster, needs and the fellow members of each overlap group", () => {
    const { vaultDir, env } = makeRepo({
      rows: [ALPHA, BETA, GAMMA],
      overlaps: { trio: ['gamma', 'alpha', 'beta'], pair: ['beta', 'alpha'], other: ['beta', 'gamma'] },
    });

    generate(env);

    expect(readNote(vaultDir, 'tools/alpha.md')).toContain(`<!-- generated:start -->

# Alpha

Does alpha things

Tier: [[T0|Lower]]

Cluster: [[0A|Models]]

Needs: [[N01|Review]]

Overlap group pair: [[beta|Beta]]

Overlap group trio: [[beta|Beta]], [[gamma|Gamma]]

<!-- generated:end -->
`);
    expect(readNote(vaultDir, 'tools/gamma.md')).toContain(
      '\nCluster: [[0A|Models]]\n\nOverlap group other: [[beta|Beta]]\n\nOverlap group trio: [[alpha|Alpha]], [[beta|Beta]]\n\n<!-- generated:end -->',
    );
  });

  test('writes a wikilink as a bare id with an alias that cannot be read as wikilink syntax', () => {
    const { vaultDir, env } = makeRepo({
      rows: [row({ ID: 'odd', Tool: 'Odd [beta] | x\\y', Needs: 'N01, N77' })],
    });

    generate(env);

    expect(readNote(vaultDir, 'tools/odd.md')).toContain('\nNeeds: [[N01|Review]], [[N77|N77]]\n');
    expect(readNote(vaultDir, 'clusters/0A.md')).toContain('\n- [[odd|Odd (beta) / x/y]]\n');
    expect(readNote(vaultDir, 'needs/N01.md')).toContain('\n| [[odd\\|Odd (beta) / x/y]] |          |\n');
  });

  test('writes the index: the tiers in the order of the matrix, and the matrix commit with nothing time-based', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });

    generate(env);

    expect(readNote(vaultDir, 'index.md')).toBe(`<!-- generated:start -->

# Agentic OS tool framework

Generated from the matrix snapshot of roadmap commit \`${FIXTURE_COMMIT}\`.

## Tiers

- [[T1|Upper]]
- [[T0|Lower]]

<!-- generated:end -->
`);
  });

  test('keeps what a partner wrote around the index block and restores an edit inside it', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const index = readNote(vaultDir, 'index.md');
    writeNote(vaultDir, 'index.md', `Start here.\n\n${index.replace('[[T0|Lower]]', '[[T0|Bottom]]')}\nMore.\n`);

    const check = generate(env, '--check');
    const result = generate(env);

    expect(check.stdout).toContain('index.md: generated block');
    expect(result.stdout).toContain('index.md: generated block');
    expect(readNote(vaultDir, 'index.md')).toBe(`Start here.\n\n${index}\nMore.\n`);
    expect(generate(env).stdout).toContain('Nothing changed.');
  });

  test('writes a need note that links its home cluster and lists its tools in a table, marking best fit', () => {
    const { vaultDir, env } = makeRepo({ rows: [GAMMA, BETA, ALPHA] });

    generate(env);

    expect(readNote(vaultDir, 'needs/N01.md')).toBe(`---
type: need
id: N01
name: Review
aliases:
  - Review
home_cluster: 1A
phase:
  - P1
  - P2
---

<!-- generated:start -->

# Review

Home cluster: [[1A|Skills]]

## Tools

| Tool             | Best fit |
| ---------------- | -------- |
| [[alpha\\|Alpha]] | Yes      |
| [[beta\\|Beta]]   |          |

<!-- generated:end -->
`);
  });

  test('a tool moved between clusters changes the tool note and the two cluster notes, all in generated text', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });
    generate(env);
    for (const cluster of ['0A', '0B']) {
      writeNote(vaultDir, `clusters/${cluster}.md`, `${readNote(vaultDir, `clusters/${cluster}.md`)}\nWritten by a partner.\n`);
    }
    const before = readTree(vaultDir);
    writeSnapshot(snapshotDir, { rows: [row({ ...ALPHA, 'Cluster ID': '0B', Cluster: 'Hosts' }), BETA] });

    const result = generate(env);

    expect(result.stdout).toContain(
      'Changed 3 notes:\n  tools/alpha.md: cluster, generated block\n  clusters/0A.md: generated block\n  clusters/0B.md: generated block\n',
    );
    const after = readTree(vaultDir);
    const changed = Object.keys(after).filter((file) => after[file] !== before[file]);
    expect(changed.sort()).toEqual(['clusters/0A.md', 'clusters/0B.md', 'tools/alpha.md']);
    expect(after['clusters/0A.md']).toContain('\n## Tools\n\nNo tool of the matrix is in this cluster.\n\n<!-- generated:end -->\n\nWritten by a partner.\n');
    expect(after['clusters/0B.md']).toContain('\n- [[alpha|Alpha]]\n- [[beta|Beta]]\n\n<!-- generated:end -->\n\nWritten by a partner.\n');
  });

  test('a cluster, tier or need removed from the snapshot keeps its note, untouched and reported', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const before = readTree(vaultDir);
    writeSnapshot(snapshotDir, {
      rows: [row({ ...ALPHA, Needs: '' })],
      clusters: { tiers: [CLUSTERS.tiers[1]], clusters: CLUSTERS.clusters.slice(0, 2) },
      needs: [],
    });

    const result = generate(env);

    expect(result.exitCode).toBe(0);
    for (const file of ['clusters/1A.md', 'tiers/T1.md', 'needs/N01.md']) expect(readTree(vaultDir)[file]).toBe(before[file]);
    expect(result.stdout).toContain(
      '3 notes not in the snapshot, left as they are:\n  clusters/1A.md\n  tiers/T1.md\n  needs/N01.md\n',
    );
  });

  test.each([
    ['missing', (note: string) => note.replace('<!-- generated:start -->\n', ''), 'fence comment is missing'],
    ['duplicated', (note: string) => `${note}\n<!-- generated:end -->\n`, 'fence comment is there more than once'],
    [
      'out of order',
      (note: string) => note.replace('<!-- generated:start -->', '<!-- x -->').replace('<!-- generated:end -->', '<!-- generated:start -->').replace('<!-- x -->', '<!-- generated:end -->'),
      'fence comments are out of order',
    ],
  ])('skips and reports a cluster note whose fence comments are %s, and writes the rest', (_name, damage, problem) => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const damaged = damage(readNote(vaultDir, 'clusters/0A.md'));
    writeNote(vaultDir, 'clusters/0A.md', damaged);
    writeSnapshot(snapshotDir, { rows: [ALPHA, GAMMA] });

    const result = generate(env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(new RegExp(`clusters/0A\\.md: (a |its )?${problem}`));
    expect(readNote(vaultDir, 'clusters/0A.md')).toBe(damaged);
    expect(readNote(vaultDir, 'tools/gamma.md')).toContain('# Gamma');
  });

  test('reports an edit to a generated key or block of a place note in check mode, and restores it on a run', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const generated = readTree(vaultDir);
    writeNote(vaultDir, 'tiers/T0.md', generated['tiers/T0.md']!.replace('name: Lower', 'name: Floor'));
    writeNote(vaultDir, 'needs/N01.md', generated['needs/N01.md']!.replace('| Yes      |', '| No       |'));
    const edited = readTree(vaultDir);

    const check = generate(env, '--check');

    expect(check.stdout).toContain('Would change 2 notes:\n  tiers/T0.md: name\n  needs/N01.md: generated block\n');
    expect(readTree(vaultDir)).toEqual(edited);
    generate(env);
    expect(readTree(vaultDir)).toEqual(generated);
  });
});
