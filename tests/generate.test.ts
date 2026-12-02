import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { FIXTURE_COMMIT, makeRepo, readNote, row, writeNote, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

function generate(env: Record<string, string>, ...args: string[]) {
  return runCli(['generate', ...args], env);
}

const ALPHA_NOTE = `---
type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs:
  - N01
used_by:
  - A
  - D
decision_class: Core v1
status: catalogued
---

<!-- generated:start -->

# Alpha

Does alpha things

Repository: [acme/alpha](https://github.com/acme/alpha)

<!-- generated:end -->
`;

const ALPHA = row({ Needs: 'N01', 'Used by': 'Architect, Designer', Repository: 'acme/alpha' });
const BETA = row({ ID: 'beta', Tool: 'Beta', Cluster: 'Hosts', 'Cluster ID': '0B', Capability: 'Hosts things' });

describe('generate', () => {
  test('creates one tool note per tool in the snapshot, named by its id, with the status catalogued', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });

    const result = generate(env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(Object.keys(readTree(vaultDir)).sort()).toEqual(['tools/alpha.md', 'tools/beta.md']);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(ALPHA_NOTE);
    expect(result.stdout).toContain(FIXTURE_COMMIT);
    expect(result.stdout).toContain('Created 2 tool notes');
    expect(result.stdout).toContain('tools/alpha.md');
    expect(result.stdout).toContain('tools/beta.md');
  });

  test('writes a tool with no needs and no repository as an empty list and a block without a link', () => {
    const { vaultDir, env } = makeRepo({ rows: [BETA] });

    generate(env);

    expect(readNote(vaultDir, 'tools/beta.md')).toBe(`---
type: tool
id: beta
name: Beta
aliases:
  - Beta
kind: Library
tier: T0
cluster: 0B
needs: []
used_by:
  - A
decision_class: Core v1
status: catalogued
---

<!-- generated:start -->

# Beta

Hosts things

<!-- generated:end -->
`);
  });

  test('changes no byte on a second run', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });
    generate(env);
    const before = readTree(vaultDir);

    const result = generate(env);

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe('');
    expect(readTree(vaultDir)).toEqual(before);
    expect(result.stdout).toContain('Nothing changed.');
  });

  test('refuses a snapshot that fails matrix validation, names each problem and writes nothing', () => {
    const { vaultDir, env } = makeRepo({
      rows: [ALPHA, row({ ID: 'Beta', Tool: 'Beta', 'Used by': 'Janitor' }), BETA],
      overlaps: { pair: ['alpha', 'ghost'] },
    });

    const result = generate(env);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('3 problems');
    expect(result.stderr).toContain("CSV row 3 ('Beta'): ID is 'Beta'");
    expect(result.stderr).toContain("CSV row 3 ('Beta'): Used by names 'Janitor', which is not a role.");
    expect(result.stderr).toContain("Overlap group 'pair': 'ghost' is not a tool ID in the CSV.");
    expect(result.stderr).toContain('Nothing was written.');
    expect(fs.existsSync(vaultDir)).toBe(false);
  });

  test('a snapshot that goes bad leaves a vault that exists as it was', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const before = readTree(vaultDir);
    writeSnapshot(snapshotDir, { rows: [row({ ...ALPHA, Tool: 'Alpha Two' }), row({ ID: 'gamma', Stars: 'many' })] });

    const result = generate(env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('Stars');
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('refuses when there is no snapshot', () => {
    const { snapshotDir, vaultDir, env } = makeRepo();
    fs.rmSync(snapshotDir, { recursive: true });

    const result = generate(env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('sync-matrix --from');
    expect(fs.existsSync(vaultDir)).toBe(false);
  });

  // A note a partner has worked on: a promoted status, partner keys, a comment
  // and a blank line in the frontmatter, and text before and after the block.
  const PARTNER_NOTE = `---
type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs:
  - N01

# checked with the vendor
used_by:
  - A
  - D
decision_class: Core v1
status: implemented
evidence: path:tools/alpha
invoke:
  - alpha
  - --version
usable_by: jk
usable_on: 2026-12-02
---
Written above the block.

<!-- generated:start -->

# Alpha

Does alpha things

Repository: [acme/alpha](https://github.com/acme/alpha)

<!-- generated:end -->

## My notes

- It needs a licence key.  
- See [[beta|Beta]].
`;

  test('leaves a note a partner has worked on exactly as it is when the matrix has not changed', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    writeNote(vaultDir, 'tools/alpha.md', PARTNER_NOTE);

    const result = generate(env);

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(PARTNER_NOTE);
  });

  test('changes only its own keys and its block when the matrix changes, and never the status', () => {
    const { vaultDir, env } = makeRepo({
      rows: [row({ ...ALPHA, Needs: '', Capability: 'Does more things', 'Decision class': 'Adapter', Repository: '' })],
    });
    writeNote(vaultDir, 'tools/alpha.md', PARTNER_NOTE);

    const result = generate(env);

    expect(result.stderr).toBe('');
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(`---
type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs: []

# checked with the vendor
used_by:
  - A
  - D
decision_class: Adapter
status: implemented
evidence: path:tools/alpha
invoke:
  - alpha
  - --version
usable_by: jk
usable_on: 2026-12-02
---
Written above the block.

<!-- generated:start -->

# Alpha

Does more things

<!-- generated:end -->

## My notes

- It needs a licence key.  
- See [[beta|Beta]].
`);
    expect(result.stdout).toContain('Changed 1 tool note');
    expect(result.stdout).toContain('tools/alpha.md: needs, decision_class, generated block');
  });

  test('restores a generator key and block text edited by hand, and puts back a key that was removed', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    writeNote(
      vaultDir,
      'tools/alpha.md',
      PARTNER_NOTE.replace('tier: T0\n', '')
        .replace('kind: Library', 'kind: Toy')
        .replace('aliases:\n  - Alpha', 'aliases: [Alpha]')
        .replace('Does alpha things', 'Does nothing'),
    );

    const result = generate(env);

    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(PARTNER_NOTE);
    expect(result.stdout).toContain('tools/alpha.md: aliases, kind, tier, generated block');
  });

  test('does not add a status to a note that lost it', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    const withoutStatus = ALPHA_NOTE.replace('status: catalogued\n', '');
    writeNote(vaultDir, 'tools/alpha.md', withoutStatus);

    generate(env);

    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(withoutStatus);
  });

  test('gives a note written by hand the keys it lacks, each after the key before it, and moves nothing', () => {
    const { vaultDir, env } = makeRepo({ rows: [BETA] });
    const byHand = (frontmatter: string) =>
      `---\n${frontmatter}---\r\nMine.\r\n<!-- generated:start -->\r\n<!-- generated:end -->\r\nAlso mine.`;
    writeNote(vaultDir, 'tools/beta.md', byHand('usable_by: jk\ncluster: 0B # moved\nid: beta\n'));

    generate(env);

    expect(readNote(vaultDir, 'tools/beta.md')).toBe(
      byHand(
        'type: tool\nusable_by: jk\ncluster: 0B # moved\nneeds: []\nused_by:\n  - A\ndecision_class: Core v1\n' +
          'id: beta\nname: Beta\naliases:\n  - Beta\nkind: Library\ntier: T0\n',
      ).replace(
        '<!-- generated:start -->\r\n<!-- generated:end -->',
        '<!-- generated:start -->\n\n# Beta\n\nHosts things\n\n<!-- generated:end -->',
      ),
    );
    const settled = readTree(vaultDir);
    generate(env);
    expect(readTree(vaultDir)).toEqual(settled);
  });

  test('fills empty frontmatter with its keys and no status', () => {
    const { vaultDir, env } = makeRepo({ rows: [BETA] });
    writeNote(vaultDir, 'tools/beta.md', '---\n---\n<!-- generated:start -->\n<!-- generated:end -->\n');

    generate(env);

    const note = readNote(vaultDir, 'tools/beta.md');
    expect(note.startsWith('---\ntype: tool\nid: beta\nname: Beta\n')).toBe(true);
    expect(note).toContain('decision_class: Core v1\n---\n<!-- generated:start -->\n\n# Beta\n');
    expect(note).not.toContain('status');
  });

  test('a renamed tool changes name and aliases only, and the file does not move', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });
    generate(env);
    writeSnapshot(snapshotDir, { rows: [row({ ...ALPHA, Tool: 'Alpha: the first' }), BETA] });
    const beta = readNote(vaultDir, 'tools/beta.md');

    const result = generate(env);

    expect(Object.keys(readTree(vaultDir)).sort()).toEqual(['tools/alpha.md', 'tools/beta.md']);
    const lines = (text: string) => text.split('\n');
    const after = lines(readNote(vaultDir, 'tools/alpha.md'));
    const differing = lines(ALPHA_NOTE).flatMap((line, index) => (line === after[index] ? [] : [after[index]]));
    expect(differing).toEqual(['name: "Alpha: the first"', '  - "Alpha: the first"', '# Alpha: the first']);
    expect(readNote(vaultDir, 'tools/beta.md')).toBe(beta);
    expect(result.stdout).toContain('tools/alpha.md: name, aliases, generated block');
  });

  test('a tool removed from the matrix keeps its note, untouched and reported', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });
    generate(env);
    const stale = readNote(vaultDir, 'tools/beta.md').replace('Hosts things', 'Edited by hand');
    writeNote(vaultDir, 'tools/beta.md', stale);
    writeSnapshot(snapshotDir, { rows: [ALPHA] });

    const result = generate(env);

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/beta.md')).toBe(stale);
    expect(result.stdout).toContain('1 tool note not in the snapshot, left as it is:\n  tools/beta.md');
  });

  test('never deletes or touches a file that is not a tool note of the snapshot', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    writeNote(vaultDir, 'tools/ghost.md', 'no frontmatter at all\n');
    writeNote(vaultDir, 'tools/readme.txt', 'not a note\n');
    writeNote(vaultDir, 'notes/idea.md', '---\ntype: note\ntitle: Idea\n---\n');
    writeNote(vaultDir, 'log.md', '# Log\n');
    const before = readTree(vaultDir);

    generate(env);

    expect(readTree(vaultDir)).toEqual({ ...before, 'tools/alpha.md': ALPHA_NOTE });
  });

  test('finds a note whose file name differs from the id only by case, and does not move it', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA] });
    writeNote(vaultDir, 'tools/Alpha.md', ALPHA_NOTE);

    const result = generate(env);

    expect(Object.keys(readTree(vaultDir))).toEqual(['tools/Alpha.md']);
    expect(result.stdout).toContain('Nothing changed.');
  });

  test.each([
    ['a missing fence comment', (note: string) => note.replace('<!-- generated:end -->\n', ''), 'fence comment is missing'],
    [
      'a fence comment written twice',
      (note: string) => `${note}\n<!-- generated:start -->\n`,
      'fence comment is there more than once',
    ],
    ['frontmatter that is not YAML', (note: string) => note.replace('kind: Library', 'kind: [Library'), 'not valid YAML'],
  ])('skips and reports a note with %s, and writes the rest', (_name, damage, problem) => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA] });
    generate(env);
    const damaged = damage(ALPHA_NOTE);
    writeNote(vaultDir, 'tools/alpha.md', damaged);
    writeSnapshot(snapshotDir, { rows: [row({ ...ALPHA, Tool: 'Alpha Two' }), BETA] });

    const result = generate(env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('tools/alpha.md');
    expect(result.stderr).toContain(problem);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(damaged);
    expect(fs.existsSync(path.join(vaultDir, 'tools/beta.md'))).toBe(true);
  });

  test('writes text from the matrix so that it reads as text, not as YAML or markdown syntax', () => {
    const { vaultDir, env } = makeRepo({
      rows: [
        row({
          ID: 'e5',
          Tool: '--no-agent',
          Kind: 'yes',
          Capability: '2. Runs <b>*fast*</b> on work_dir, see [[beta]] #tag and C# ==now==',
          Repository: 'acme/no_agent',
        }),
      ],
    });

    generate(env);

    const note = readNote(vaultDir, 'tools/e5.md');
    expect(note).toContain('\nid: "e5"\nname: "--no-agent"\naliases:\n  - "--no-agent"\nkind: "yes"\n');
    expect(note).toContain('\n# --no-agent\n');
    expect(note).toContain('\n2\\. Runs \\<b>\\*fast\\*\\</b> on work_dir, see \\[\\[beta\\]\\] \\#tag and C# \\=\\=now\\=\\=\n');
    expect(note).toContain('\nRepository: [acme/no_agent](https://github.com/acme/no_agent)\n');
  });
});

describe('generate --check', () => {
  test('lists every note it would create and writes nothing', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });

    const result = generate(env, '--check');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Would create 2 tool notes:\n  tools/alpha.md\n  tools/beta.md');
    expect(result.stdout).toContain('nothing was written');
    expect(fs.existsSync(vaultDir)).toBe(false);
  });

  test('lists every note and key it would change and writes nothing', () => {
    const { snapshotDir, vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });
    generate(env);
    writeNote(vaultDir, 'tools/ghost.md', ALPHA_NOTE);
    const before = readTree(vaultDir);
    const gamma = row({ ID: 'gamma', Tool: 'Gamma' });
    writeSnapshot(snapshotDir, {
      rows: [row({ ...ALPHA, Tool: 'Alpha Two', 'Cluster ID': '0B', Cluster: 'Hosts' }), BETA, gamma],
    });

    const result = generate(env, '--check');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Would create 1 tool note:\n  tools/gamma.md');
    expect(result.stdout).toContain('Would change 1 tool note:\n  tools/alpha.md: name, aliases, cluster, generated block');
    expect(result.stdout).toContain('tools/ghost.md');
    expect(result.stdout).not.toContain('tools/beta.md');
    expect(readTree(vaultDir)).toEqual(before);

    const run = generate(env);
    expect(run.stdout).toContain('Created 1 tool note:\n  tools/gamma.md');
    expect(run.stdout).toContain('Changed 1 tool note:\n  tools/alpha.md: name, aliases, cluster, generated block');
    expect(generate(env, '--check').stdout).toContain('A run would change nothing.');
  });

  test('refuses a snapshot that fails matrix validation, as a run does', () => {
    const { vaultDir, env } = makeRepo({ rows: [row({ 'Best fit': 'Maybe' })] });

    const result = generate(env, '--check');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('Best fit');
    expect(fs.existsSync(vaultDir)).toBe(false);
  });

  test('rejects an argument it does not know', () => {
    const { vaultDir, env } = makeRepo();

    const result = generate(env, '--force');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: generate [--check]');
    expect(fs.existsSync(vaultDir)).toBe(false);
  });
});
