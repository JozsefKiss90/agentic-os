import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { FIXTURE_COMMIT, makeRepo, readNote, row, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

const ALPHA = row({ Needs: 'N01' });
const BETA = row({ ID: 'beta', Tool: 'Beta', Cluster: 'Hosts', 'Cluster ID': '0B', 'Decision class': 'Optional / benchmark' });

/** A fixture repo whose vault the generator has just written. */
function generatedRepo(rows = [ALPHA, BETA]) {
  const repo = makeRepo({ rows });
  const generated = runCli(['generate'], repo.env);
  if (generated.exitCode !== 0) throw new Error(generated.stderr);
  return repo;
}

function lint(env: Record<string, string>, ...args: string[]) {
  return runCli(['lint', ...args], env);
}

describe('lint on a vault the generator has just written', () => {
  test('exits with 0, prints the matrix commit and writes nothing', () => {
    const { vaultDir, env } = generatedRepo();
    const before = readTree(vaultDir);

    const result = lint(env);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(`Matrix snapshot of roadmap commit ${FIXTURE_COMMIT}`);
    expect(result.stdout).toContain('0 errors');
    expect(result.stdout).toContain('0 findings');
    expect(readTree(vaultDir)).toEqual(before);
  });
});

/** Changes one note of the vault in place. */
function edit(vaultDir: string, relative: string, change: (source: string) => string): void {
  writeNote(vaultDir, relative, change(readNote(vaultDir, relative)));
}

/** The report's lines under one grade's heading. */
function graded(stdout: string, grade: 'Errors' | 'Findings'): string[] {
  const lines = stdout.split('\n');
  const start = lines.indexOf(`${grade}:`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !line.startsWith('  '));
  return rest.slice(0, end === -1 ? rest.length : end).map((line) => line.trim());
}

describe('lint errors, which fail the run', () => {
  test('a matrix row with no note', () => {
    const { vaultDir, env } = generatedRepo();
    fs.rmSync(path.join(vaultDir, 'tools/beta.md'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    const errors = graded(result.stdout, 'Errors');
    // The cluster note still lists it; its link is not reported a second time.
    expect(errors).toEqual(['tools/beta.md: the matrix has this tool and the vault has no note for it']);
    expect(result.stderr).toContain('lint failed: 1 error.');
  });

  test('a vault without its index, and lint writes nothing on an error', () => {
    const { vaultDir, env } = generatedRepo();
    fs.rmSync(path.join(vaultDir, 'index.md'));
    const before = readTree(vaultDir);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual(['index.md: the vault has no index']);
    expect(readTree(vaultDir)).toEqual(before);
  });

  test('a note the generator cannot read safely', () => {
    const { vaultDir, env } = generatedRepo();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('<!-- generated:end -->\n', ''));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual(['tools/beta.md: a fence comment is missing']);
  });
});

describe('lint errors in frontmatter', () => {
  test('a note that fails its schema', () => {
    const { vaultDir, env } = generatedRepo();
    edit(vaultDir, 'tools/alpha.md', (source) => source.replace('status: catalogued', 'status: done'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    const errors = graded(result.stdout, 'Errors');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^tools\/alpha\.md: fails its schema at status: /);
  });

  test('a note outside the snapshot without frontmatter, or with frontmatter that cannot be read', () => {
    const { vaultDir, env } = generatedRepo();
    writeNote(vaultDir, 'tools/ghost.md', 'just a body\n');
    writeNote(vaultDir, 'clusters/zz.md', '---\ntype: tool\n- a\n---\n');

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    const errors = graded(result.stdout, 'Errors');
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^clusters\/zz\.md: fails its schema: /);
    expect(errors[1]).toBe('tools/ghost.md: fails its schema: it does not start with frontmatter');
    expect(graded(result.stdout, 'Findings')).toEqual([
      'clusters/zz.md: not in the matrix snapshot; awaiting prune',
      'tools/ghost.md: not in the matrix snapshot; awaiting prune',
    ]);
  });

  test('an unknown frontmatter key, in a tool note and in a cluster note', () => {
    const { vaultDir, env } = generatedRepo();
    edit(vaultDir, 'tools/alpha.md', (source) => source.replace('status: catalogued', 'status: catalogued\ncolour: red'));
    edit(vaultDir, 'clusters/0A.md', (source) => source.replace('tier: T0', 'tier: T0\nowner: someone'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'clusters/0A.md: an unknown frontmatter key: owner',
      'tools/alpha.md: an unknown frontmatter key: colour',
    ]);
  });

  test('an implemented tool without the keys its status requires', () => {
    const { vaultDir, env } = generatedRepo();
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('status: catalogued', 'status: implemented\nevidence: path:/opt/beta'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'tools/beta.md: fails its schema: status implemented requires invoke, usable_by, usable_on, moved_by, moved_on, moved_from',
    ]);
  });
});

describe('lint errors in names', () => {
  test('an id that exists twice, compared without regard to case', () => {
    const { env } = generatedRepo([ALPHA, BETA, row({ ID: 't0', Tool: 'Tee' })]);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'tiers/T0.md: the id T0 is also the id of tools/t0.md, apart from case',
      'tools/t0.md: the id t0 is also the id of tiers/T0.md, apart from case',
    ]);
  });

  test('an id written in the frontmatter of a second note', () => {
    const { vaultDir, env } = generatedRepo();
    writeNote(vaultDir, 'tools/alpha-copy.md', readNote(vaultDir, 'tools/alpha.md'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'tools/alpha-copy.md: the id alpha is also the id of tools/alpha.md, apart from case',
      'tools/alpha.md: the id alpha is also the id of tools/alpha-copy.md, apart from case',
    ]);
  });

  test('notes that differ only in case are reported once, by check mode', () => {
    const { vaultDir, env } = generatedRepo();
    writeNote(vaultDir, 'tools/Alpha.md', readNote(vaultDir, 'tools/alpha.md'));

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'tools/Alpha.md: more than one note is named tools/alpha.md, apart from case',
      'tools/alpha.md: more than one note is named tools/alpha.md, apart from case',
    ]);
  });

  test('free notes that differ only in case', () => {
    const { vaultDir, env } = generatedRepo();
    const free = '---\ntype: note\ntitle: A thought\n---\n\nText.\n';
    writeNote(vaultDir, 'notes/Foo.md', free);
    writeNote(vaultDir, 'notes/foo.md', free);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'notes/Foo.md: the id Foo is also the id of notes/foo.md, apart from case',
      'notes/foo.md: the id foo is also the id of notes/Foo.md, apart from case',
    ]);
  });

  test('a free note named like an id, the index or the log', () => {
    const { vaultDir, env } = generatedRepo();
    const free = '---\ntype: note\ntitle: A thought\n---\n\nText.\n';
    writeNote(vaultDir, 'notes/Alpha.md', free);
    writeNote(vaultDir, 'notes/index.md', free);
    writeNote(vaultDir, 'notes/LOG.md', free);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'notes/Alpha.md: a free note named like the id of tools/alpha.md',
      'notes/LOG.md: a free note named like the move log',
      'notes/index.md: a free note named like the index',
    ]);
  });
});

describe('lint errors in note bodies', () => {
  test('a construct outside the closed feature list, with its line and column', () => {
    const { vaultDir, env } = generatedRepo();
    const before = readNote(vaultDir, 'tools/alpha.md');
    const line = before.split('\n').length + 1;
    writeNote(vaultDir, 'tools/alpha.md', `${before}\nA ~~struck~~ word.\n`);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      `tools/alpha.md: strikethrough at line ${line}, column 3 is outside the closed feature list`,
    ]);
  });

  test('a wikilink that resolves to nothing, with its line and column', () => {
    const { vaultDir, env } = generatedRepo();
    const before = readNote(vaultDir, 'tools/alpha.md');
    const line = before.split('\n').length + 1;
    writeNote(vaultDir, 'tools/alpha.md', `${before}\nSee [[nowhere|Somewhere]].\n`);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([`tools/alpha.md: the wikilink to nowhere at line ${line}, column 5 resolves to nothing`]);
  });

  test('a link to a heading resolves on the note part only, and a link that shows an old name is not reported', () => {
    const { vaultDir, env } = generatedRepo();
    edit(
      vaultDir,
      'tools/alpha.md',
      (source) => `${source}\nSee [[beta#Not a heading there|Beta's usage]], [[BETA|Old Beta name]], [[#Here]], [[index]] and [[log]].\n`,
    );
    writeNote(vaultDir, 'log.md', '# Move log\n');

    const result = lint(env);

    expect(result.stdout).toContain('0 errors, 0 findings');
    expect(result.exitCode).toBe(0);
  });
});

describe('lint errors in the vault layout', () => {
  test('a markdown file at the root other than the index and the log, and one in a folder the layout does not have', () => {
    const { vaultDir, env } = generatedRepo();
    const free = '---\ntype: note\ntitle: A thought\n---\n\n> Quoted [[nowhere]].\n';
    writeNote(vaultDir, 'README.md', free);
    writeNote(vaultDir, 'notes/sub/x.md', free);
    writeNote(vaultDir, 'drafts/y.md', free);
    writeNote(vaultDir, 'tools/old/z.md', free);
    // Obsidian's own folders are not part of the layout lint checks.
    writeNote(vaultDir, '.obsidian/snippets.md', free);
    writeNote(vaultDir, '.trash/gone.md', free);
    writeNote(vaultDir, 'notes/idea.md', '---\ntype: note\ntitle: An idea\n---\n\nSee [[README]] and [[x]].\n');

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      'README.md: a file the vault layout does not have; folders are flat by note type',
      'drafts/y.md: a file the vault layout does not have; folders are flat by note type',
      'notes/idea.md: the wikilink to README at line 6, column 5 resolves to nothing',
      'notes/idea.md: the wikilink to x at line 6, column 20 resolves to nothing',
      'notes/sub/x.md: a file the vault layout does not have; folders are flat by note type',
      'tools/old/z.md: a file the vault layout does not have; folders are flat by note type',
    ]);
  });
});

describe('a path-qualified wikilink or one that spells the extension', () => {
  test('resolves the way Obsidian resolves it', () => {
    const { vaultDir, env } = generatedRepo();
    edit(
      vaultDir,
      'tools/alpha.md',
      (source) => `${source}\nSee [[tools/beta]], [[beta.md]], [[Tools/Beta.md#Usage|Beta]], [[index.md]] and [[clusters/beta]].\n`,
    );
    const line = readNote(vaultDir, 'tools/alpha.md').split('\n').length - 1;

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(graded(result.stdout, 'Errors')).toEqual([
      `tools/alpha.md: the wikilink to clusters/beta at line ${line}, column 81 resolves to nothing`,
    ]);
  });
});

describe('a free note under the free-notes folder', () => {
  test('is linted and its links resolved like any other note, and other notes can link to it', () => {
    const { vaultDir, env } = generatedRepo();
    writeNote(vaultDir, 'notes/idea.md', '---\ntype: note\ntitle: An idea\n---\n\nBuilds on [[alpha|Alpha]] and [[cluster-9|Cluster 9]].\n\n> Quoted.\n');
    writeNote(vaultDir, 'notes/untitled.md', '---\ntype: note\n---\n\nNo title.\n');
    // What Obsidian makes of "new note" before anything is typed.
    writeNote(vaultDir, 'notes/Untitled 1.md', '');
    edit(vaultDir, 'tools/beta.md', (source) => `${source}\nSee [[idea|the idea]].\n`);

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    const errors = graded(result.stdout, 'Errors');
    expect(errors).toHaveLength(4);
    expect(errors[0]).toBe('notes/Untitled 1.md: fails its schema: it does not start with frontmatter');
    errors.shift();
    expect(errors[0]).toBe('notes/idea.md: block quote at line 8, column 1 is outside the closed feature list');
    expect(errors[1]).toBe('notes/idea.md: the wikilink to cluster-9 at line 6, column 31 resolves to nothing');
    expect(errors[2]).toMatch(/^notes\/untitled\.md: fails its schema at title: /);
  });
});

/** Promotes a tool by hand, with every key an implemented tool requires. */
function implemented(source: string): string {
  return source.replace(
    'status: catalogued',
    [
      'status: implemented',
      'evidence: path:/opt/tool',
      'invoke:',
      '  - tool',
      '  - --version',
      'usable_by: jk',
      'usable_on: 2026-12-02',
      'moved_by: jk',
      'moved_on: 2026-12-02',
      'moved_from: catalogued',
    ].join('\n'),
  );
}

/** Promotes tools by hand: each note as `implemented` makes it, and the move log line its last-move keys agree with. */
function promoteByHand(vaultDir: string, ids: string[]): void {
  for (const id of ids) edit(vaultDir, `tools/${id}.md`, implemented);
  const lines = ids.map((id) => `- 2026-12-02 · [[${id}|${id}]] · catalogued → implemented · jk · \`path:/opt/tool\``);
  writeNote(vaultDir, 'log.md', `# Move log\n\n${lines.join('\n')}\n`);
}

describe('lint findings, which do not fail the run', () => {
  test('an edit to a generated key or inside the generated block', () => {
    const { vaultDir, env } = generatedRepo();
    edit(vaultDir, 'tools/alpha.md', (source) => source.replace('name: Alpha', 'name: Alpha by hand'));
    edit(vaultDir, 'tools/beta.md', (source) => source.replace('Does alpha things', 'Does beta things'));

    const result = lint(env);

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual([
      'tools/alpha.md: an edit to what the generator owns (name); the next generate puts it back',
      'tools/beta.md: an edit to what the generator owns (generated block); the next generate puts it back',
    ]);
  });

  test('a note awaiting prune', () => {
    const { vaultDir } = generatedRepo();
    const { env: narrower } = makeRepo({ rows: [ALPHA] });

    const result = lint({ ...narrower, AGENTIC_OS_VAULT_DIR: vaultDir });

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toContain('tools/beta.md: not in the matrix snapshot; awaiting prune');
  });
});

describe('lint findings on decision class and aliases', () => {
  test('a tool that is implemented while its decision class says out of scope, unverified, reference or guarded', () => {
    const { vaultDir, env } = generatedRepo([
      ALPHA,
      row({ ID: 'ref', Tool: 'Ref', 'Decision class': 'Reference / concept' }),
      row({ ID: 'guard', Tool: 'Guard', 'Decision class': 'Delay / guarded' }),
      row({ ID: 'unver', Tool: 'Unver', 'Decision class': 'Unverified' }),
      row({ ID: 'oos', Tool: 'Oos', 'Decision class': 'Out of scope' }),
      row({ ID: 'still', Tool: 'Still', 'Decision class': 'Reference / concept' }),
    ]);
    promoteByHand(vaultDir, ['alpha', 'ref', 'guard', 'unver', 'oos']);

    const result = lint(env);

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Errors')).toEqual([]);
    expect(graded(result.stdout, 'Findings')).toEqual([
      'tools/guard.md: implemented while its decision class is Delay / guarded',
      'tools/oos.md: implemented while its decision class is Out of scope',
      'tools/ref.md: implemented while its decision class is Reference / concept',
      'tools/unver.md: implemented while its decision class is Unverified',
    ]);
  });

  test('a hold-back word inside a longer word is not a hold-back class', () => {
    const { vaultDir, env } = generatedRepo([ALPHA, row({ ID: 'pick', Tool: 'Pick', 'Decision class': 'Unguarded pick' })]);
    promoteByHand(vaultDir, ['pick']);

    const result = lint(env);

    expect(graded(result.stdout, 'Findings')).toEqual([]);
  });

  test('an alias that equals another note\'s id, apart from case', () => {
    const { env } = generatedRepo([ALPHA, BETA, row({ ID: 'gamma', Tool: 'BETA' })]);

    const result = lint(env);

    expect(result.exitCode).toBe(0);
    expect(graded(result.stdout, 'Findings')).toEqual(['tools/gamma.md: its alias BETA is the id of tools/beta.md']);
  });
});

describe('the lint to-do count', () => {
  test('counts the "Core v1" tools still catalogued, and fails nothing', () => {
    const { vaultDir, env } = generatedRepo([ALPHA, BETA, row({ ID: 'gamma', Tool: 'Gamma' }), row({ ID: 'delta', Tool: 'Delta' })]);
    promoteByHand(vaultDir, ['delta']);

    const result = lint(env);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('To do: 2 "Core v1" tools still catalogued.');
    expect(result.stdout).toContain('0 errors, 0 findings, 2 to do.');
  });
});

describe('lint is called', () => {
  test('wrongly: an argument it does not know exits with 2', () => {
    const { env } = generatedRepo();

    const result = lint(env, '--fix');

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('Usage: lint');
  });

  test('on a snapshot that fails matrix validation: exits with 1 and names the problem', () => {
    const { env } = makeRepo({ rows: [row({ 'Used by': 'Janitor' })] });

    const result = lint(env);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('fails matrix validation');
    expect(result.stderr).toContain('Janitor');
  });
});
