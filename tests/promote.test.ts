import { afterEach, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runCli } from '@/engine/cli';
import { checkFeatureList, htmlToMarkdown, markdownToHtml, readMeaning } from '@/engine/translate';
import { git, readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { readNote, row, writeNote } from './fixture-vault';

afterEach(removeTempDirs);

function promote(env: Record<string, string>, ...args: string[]) {
  return runCli(['promote', ...args], env);
}

const ALPHA_BEFORE = `---
type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs: []
used_by:
  - A
decision_class: Core v1
status: catalogued
---

<!-- generated:start -->

# Alpha

Does alpha things

Tier: [[T0|Lower]]

Cluster: [[0A|Models]]

<!-- generated:end -->
`;

describe('promote', () => {
  test('writes the move to a triggered tool note in normal-form position and one line to the move log', () => {
    const { vaultDir, env } = makeGitVault();
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(ALPHA_BEFORE);

    const result = promote(env, 'alpha', '--evidence', 'path:/usr/lib/alpha', '--attest', '--', 'alpha', '--version');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(
      ALPHA_BEFORE.replace(
        'status: catalogued\n',
        [
          'status: implemented',
          'evidence: "path:/usr/lib/alpha"',
          'invoke:',
          '  - alpha',
          '  - "--version"',
          'usable_by: ada',
          'usable_on: 2026-12-02',
          'moved_by: ada',
          'moved_on: 2026-12-02',
          'moved_from: catalogued',
          '',
        ].join('\n'),
      ),
    );
    expect(readNote(vaultDir, 'log.md')).toBe(
      '# Move log\n\n- 2026-12-02 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/usr/lib/alpha`\n',
    );
  });
});

/** Every file in the fixture repo but git's own, for "nothing was written" checks. */
function repoFiles(repo: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readTree(repo)).filter(([file]) => !file.startsWith('.git/')));
}

const ARGS = ['--evidence', 'path:/usr/lib/alpha', '--attest', '--', 'alpha', '--version'];

const GAMMA = row({ ID: 'gamma', Tool: 'Gamma', Kind: 'MCP server', Capability: 'Serves gamma' });

/** The partner keys a promote writes after `status`, with the activity key a standing tool gets. */
function partnerKeys(activity: string[] = []): string {
  return [
    'status: implemented',
    'evidence: "path:/usr/lib/alpha"',
    'invoke:',
    '  - alpha',
    '  - "--version"',
    'usable_by: ada',
    'usable_on: 2026-12-02',
    ...activity,
    'moved_by: ada',
    'moved_on: 2026-12-02',
    'moved_from: catalogued',
    '',
  ].join('\n');
}

describe('promote a standing tool', () => {
  test('writes the probe it is given between the attestation and the last move', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    const before = readNote(vaultDir, 'tools/gamma.md');

    const result = promote(env, 'gamma', '--probe', 'port:8080', ...ARGS);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/gamma.md')).toBe(
      before.replace('status: catalogued\n', partnerKeys(['probe: "port:8080"'])),
    );
  });

  test('writes the declared activity it is given', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    const before = readNote(vaultDir, 'tools/gamma.md');

    const result = promote(env, 'gamma', '--active-declared', 'no', ...ARGS);

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/gamma.md')).toBe(before.replace('status: catalogued\n', partnerKeys(['active_declared: "no"'])));
  });

  test.each([
    ['both', ['--probe', 'port:8080', '--active-declared', 'yes'], 'not both'],
    ['neither', [], 'needs a probe or active_declared'],
  ])('refuses %s of a probe and a declared activity, and writes nothing', (_, activity, message) => {
    const { repo, env } = makeGitVault({ rows: [row(), GAMMA] });
    const before = repoFiles(repo);

    const result = promote(env, 'gamma', ...activity, ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
  });
});

describe('presence', () => {
  test.each([
    ['MCP server', 'MCP server family', 'standing'],
    ['Model', 'Model family', 'standing'],
    ['Database', 'Platform or infrastructure family', 'standing'],
    ['App (self-hosted)', 'App or CLI family, a kind that is always standing', 'standing'],
    ['Agent runtime', 'App or CLI family, a kind that is always standing', 'standing'],
    ['Messaging gateway', 'Feature or capability family, a kind that is always standing', 'standing'],
    ['CLI', 'App or CLI family', 'triggered'],
    ['Library', 'Library or framework family', 'triggered'],
  ])('a %s (%s) is %s', (kind, _, presence) => {
    const { vaultDir, env } = makeGitVault({ rows: [row({ Kind: kind })] });

    const withoutActivity = promote(env, 'alpha', ...ARGS);

    if (presence === 'triggered') {
      expect(withoutActivity.exitCode).toBe(0);
      expect(readNote(vaultDir, 'tools/alpha.md')).not.toMatch(/probe|active_declared/);
    } else {
      expect(withoutActivity.exitCode).toBe(1);
      expect(withoutActivity.stderr).toContain('is a standing tool');
      expect(promote(env, 'alpha', '--probe', 'process:alpha', ...ARGS).exitCode).toBe(0);
    }
  });

  test('a triggered tool given a probe or a declared activity is refused, and nothing is written', () => {
    const { repo, env } = makeGitVault();
    const before = repoFiles(repo);

    for (const activity of [['--probe', 'process:alpha'], ['--active-declared', 'yes']]) {
      const result = promote(env, 'alpha', ...activity, ...ARGS);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('alpha is a triggered tool');
    }
    expect(repoFiles(repo)).toEqual(before);
  });

  test.each([
    ['gamma', ['--probe', 'port:8080', '--active-declared', 'yes'], 'gamma is a standing tool, which has exactly one of probe and active_declared: give --probe or --active-declared, not both.'],
    ['gamma', [], 'gamma is a standing tool, which needs a probe or active_declared: give --probe or --active-declared.'],
    ['alpha', ['--probe', 'process:alpha'], 'alpha is a triggered tool, which takes neither a probe nor active_declared.'],
  ])('the activity refusal for %s given %j says why in these words', (id, activity, message) => {
    const { env } = makeGitVault({ rows: [row(), GAMMA] });

    const result = promote(env, id, ...activity, ...ARGS);

    expect(result.stderr).toBe(`promote refused: ${message}\nNothing was written.\n`);
  });

  test('the presence override on the note wins over the kind family', () => {
    const { repo, vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_BEFORE.replace('status: catalogued\n', 'status: catalogued\npresence: standing\n'));
    const before = repoFiles(repo);

    const refused = promote(env, 'alpha', ...ARGS);
    expect(refused.stderr).toContain('alpha is a standing tool');
    expect(repoFiles(repo)).toEqual(before);

    expect(promote(env, 'alpha', '--probe', 'file:/run/alpha.pid', ...ARGS).exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('presence: standing\nprobe: "file:/run/alpha.pid"\nmoved_by: ada\n');
  });

  test('a kind with no family in the vocabulary is refused unless the note overrides its presence', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row({ Kind: 'Gadget' })] });

    const refused = promote(env, 'alpha', ...ARGS);
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain('"Gadget"');

    writeNote(vaultDir, 'tools/alpha.md', readNote(vaultDir, 'tools/alpha.md').replace('status: catalogued\n', 'status: catalogued\npresence: triggered\n'));
    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);
  });
});

describe('promote refuses a missing or malformed value, naming the key, and writes nothing', () => {
  test.each([
    ['no evidence', ['--attest', '--', 'alpha'], 'evidence is missing'],
    ['evidence without a prefix', ['--evidence', '/usr/lib/alpha', '--attest', '--', 'alpha'], 'evidence: must start with path:, config: or url:'],
    ['evidence on two lines', ['--evidence', 'path:/a\nb', '--attest', '--', 'alpha'], 'evidence: must be on one line'],
    ['no invoke call', ['--evidence', 'path:/a', '--attest'], 'invoke is missing'],
    ['an empty invoke call', ['--evidence', 'path:/a', '--attest', '--'], 'invoke is missing'],
    ['an empty invoke argument', ['--evidence', 'path:/a', '--attest', '--', 'alpha', ''], 'invoke: an argument is empty'],
    ['no attestation', ['--evidence', 'path:/a', '--', 'alpha'], 'usable_by and usable_on are missing'],
    ['a probe without a prefix', ['--probe', 'localhost:80', ...ARGS], 'probe: must start with process:, port:, http: or file:'],
    ['a declared activity that is not yes or no', ['--active-declared', 'true', ...ARGS], 'active_declared:'],
  ])('%s', (_, args, message) => {
    const { repo, env } = makeGitVault({ rows: [row(), GAMMA] });
    const before = repoFiles(repo);

    const result = promote(env, 'gamma', ...args);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('the problems are listed one to a line, under the tool they stop', () => {
    const { env } = makeGitVault();

    const result = promote(env, 'alpha', '--evidence', 'nowhere');

    expect(result.stderr).toBe(
      'promote refused: alpha cannot be promoted with what was given:\n' +
        '  - evidence: must start with path:, config: or url:\n' +
        '  - invoke is missing: give the call after --, one argument per word\n' +
        '  - usable_by and usable_on are missing: give --attest to attest that you have used the tool for real\n' +
        'Nothing was written.\n',
    );
  });

  test('every problem is named at once', () => {
    const { env } = makeGitVault();

    const result = promote(env, 'alpha', '--evidence', 'nowhere');

    expect(result.stderr).toContain('evidence: must start with');
    expect(result.stderr).toContain('invoke is missing');
    expect(result.stderr).toContain('usable_by and usable_on are missing');
  });

  test.each([
    [[], 'needs the id'],
    [['alpha', 'beta', ...ARGS], 'does not know "beta"'],
    [['alpha', '--evidence'], '--evidence needs a value'],
    [['alpha', '--evidence', '--attest', '--', 'alpha'], '--evidence needs a value'],
    [['alpha', '--probe', '--evidence', 'path:/a', '--attest', '--', 'alpha'], '--probe needs a value'],
    [['alpha', '--evidence', 'path:/a', ...ARGS], '--evidence is given more than once'],
    [['alpha', '--force', ...ARGS], 'does not know "--force"'],
  ])('a wrong call %j exits with 2', (args, message) => {
    const { repo, env } = makeGitVault();
    const before = repoFiles(repo);

    const result = promote(env, ...args);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('Usage: promote <id>');
    expect(repoFiles(repo)).toEqual(before);
  });
});

describe('the partner', () => {
  test('is named by the handle the partner list gives the git author email', () => {
    const { vaultDir, env } = makeGitVault({}, 'ADA.Second@example.invalid');

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('usable_by: ada\n');
    expect(readNote(vaultDir, 'tools/alpha.md')).not.toContain('example.invalid');
  });

  test('an identity not on the partner list is refused, and nothing is written', () => {
    const { repo, env } = makeGitVault({}, 'agent@example.invalid');
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('agent@example.invalid is not on the partner list');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a vault outside a git checkout is refused', () => {
    const { repo, env } = makeGitVault();
    fs.rmSync(path.join(repo, '.git'), { recursive: true });
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('is not in a git checkout');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a git that cannot read the vault\'s repo is refused with git\'s reason', () => {
    const { repo, env } = makeGitVault();
    fs.appendFileSync(path.join(repo, '.git', 'config'), '[broken\n');
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /^promote refused: git cannot read the repo that holds the vault at .*: bad config line \d+ in file .*config\.\nNothing was written\.\n$/,
    );
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a missing partner list is refused', () => {
    const { repo, env } = makeGitVault();
    fs.rmSync(env.AGENTIC_OS_PARTNERS_FILE as string);
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('there is no partner list');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a partner list that gives one email to two handles is refused', () => {
    const { env } = makeGitVault();
    fs.writeFileSync(
      env.AGENTIC_OS_PARTNERS_FILE as string,
      JSON.stringify({ version: 1, partners: { ada: ['ada@example.invalid'], bob: ['Ada@example.invalid'] } }),
    );

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('to both ada and bob');
  });
});

describe('what promote leaves alone', () => {
  test('it does not commit: HEAD is where it was and the two files are left changed for the partner', () => {
    const { repo, env, head } = makeGitVault();

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    expect(git(repo, 'rev-parse', 'HEAD')).toBe(head);
    const changes = git(repo, 'status', '--porcelain', '--untracked-files=all').split('\n').map((line) => line.trim());
    expect(changes.sort()).toEqual(['?? vault/log.md', 'M vault/tools/alpha.md']);
  });

  test('it does not check that the evidence resolves or that the call runs', () => {
    const { vaultDir, env } = makeGitVault();

    const result = promote(env, 'alpha', '--evidence', 'url:https://nowhere.invalid/alpha', '--attest', '--', 'no-such-command-anywhere', '--ping');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('not checked');
    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('  - no-such-command-anywhere\n');
  });

  test('a tool that is not catalogued is refused', () => {
    const { repo, env } = makeGitVault();
    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('alpha is implemented');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a vocabulary whose kind map cannot be read is refused, not thrown', () => {
    const { repo, env } = makeGitVault({ raw: { vocabulary: '{"kind": {"Library or framework": "Library"}}\n' } });
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('promote refused: the vocabulary file\'s "kind" map');
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('a tool that is not in the snapshot is refused', () => {
    const { env } = makeGitVault();

    const result = promote(env, 'zeta', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('no tool zeta in the matrix snapshot');
  });

  test('the id is matched without regard to case', () => {
    const { vaultDir, env } = makeGitVault();

    expect(promote(env, 'ALPHA', ...ARGS).exitCode).toBe(0);

    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('status: implemented\n');
  });
});

describe('the frontmatter splice', () => {
  /** Alpha's note with `partner` in place of its status line and `body` after the generated block. */
  function alphaWith(partner: string, body = ''): string {
    return ALPHA_BEFORE.replace('status: catalogued\n', partner) + body;
  }

  test('inserts each key in normal-form position and leaves every other byte, comments and the free body too', () => {
    const { vaultDir, env } = makeGitVault();
    const body = '\n## Notes\n\nWe tried it on *one* repo.\n';
    writeNote(vaultDir, 'tools/alpha.md', alphaWith('# Partner keys below\nstatus: catalogued # set by generate\n# end of keys\n', body));

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(
      alphaWith(
        '# Partner keys below\n' +
          partnerKeys().replace('status: implemented\n', 'status: implemented # set by generate\n').replace(/\n$/, '') +
          '\n# end of keys\n',
        body,
      ),
    );
  });

  test.each([
    ['an empty flow list', 'invoke: []'],
    ['no value', 'invoke:'],
    ['an empty flow list with a comment', 'invoke: [] # fill in'],
  ])('adds the first item to a list that is there with %s', (_, invoke) => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', alphaWith(`status: catalogued\n${invoke}\n`));

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    const comment = invoke.includes('#') ? ' # fill in' : '';
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(
      alphaWith(partnerKeys().replace('  - "--version"\n', `  - "--version"${comment}\n`)),
    );
  });

  test('removes the activity key the partner did not give, with its comment, and keeps the lines after it', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    const before = readNote(vaultDir, 'tools/gamma.md');
    writeNote(vaultDir, 'tools/gamma.md', before.replace('status: catalogued\n', 'status: catalogued\nprobe: "port:1" # old guess\n# keep me\n'));

    const result = promote(env, 'gamma', '--active-declared', 'yes', ...ARGS);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Removed probe ("port:1") from gamma: a standing tool has exactly one of probe and active_declared.');
    expect(readNote(vaultDir, 'tools/gamma.md')).toBe(
      before.replace(
        'status: catalogued\n',
        `${partnerKeys(['active_declared: "yes"'])}# keep me\n`,
      ),
    );
  });

  test('replaces a partner key that is there in its place, even out of normal-form order', () => {
    const { vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', ALPHA_BEFORE.replace('type: tool\n', 'type: tool\nevidence: "url:https://old.invalid"\n'));

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    const after = readNote(vaultDir, 'tools/alpha.md');
    expect(after.startsWith('---\ntype: tool\nevidence: "path:/usr/lib/alpha"\nid: alpha\n')).toBe(true);
    expect(after).toContain('status: implemented\ninvoke:\n');
  });

  test('writes a note with CRLF line endings in CRLF throughout', () => {
    const { vaultDir, env } = makeGitVault();
    const crlf = (text: string) => text.replaceAll('\n', '\r\n');
    writeNote(vaultDir, 'tools/alpha.md', crlf(ALPHA_BEFORE));

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);

    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(crlf(alphaWith(partnerKeys())));
  });

  test('refuses a note whose frontmatter is not written one key to a line', () => {
    const { repo, vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', alphaWith('status: catalogued\n').replace(/^---\n[\s\S]*?\n---\n/, '---\n{type: tool, id: alpha, status: catalogued}\n---\n'));
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not written one key to a line');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('refuses a change that would leave the note failing its schema, naming the key', () => {
    const { repo, vaultDir, env } = makeGitVault();
    writeNote(vaultDir, 'tools/alpha.md', alphaWith('status: catalogued\nflavour: sweet\n'));
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('would fail the tool note schema');
    expect(result.stderr).toContain('flavour');
    expect(repoFiles(repo)).toEqual(before);
  });
});

describe('the move log', () => {
  test('gets one line appended per move, newest last, and keeps what was there', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), row({ ID: 'beta', Tool: 'Beta [b]' })] });
    writeNote(vaultDir, 'log.md', '# Move log\n\n- 2026-11-25 · [[old|Old]] · catalogued → implemented · bob · `url:x`');

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);
    expect(promote(env, 'beta', '--evidence', 'config:`a``b`', '--attest', '--', 'beta').exitCode).toBe(0);

    expect(readNote(vaultDir, 'log.md')).toBe(
      '# Move log\n\n' +
        '- 2026-11-25 · [[old|Old]] · catalogued → implemented · bob · `url:x`\n' +
        '- 2026-12-02 · [[alpha|Alpha]] · catalogued → implemented · ada · `path:/usr/lib/alpha`\n' +
        '- 2026-12-02 · [[beta|Beta (b)]] · catalogued → implemented · ada · ``` config:`a``b` ```\n',
    );
  });
});

describe('a move log in the way', () => {
  test('is refused, and the note is left as it was', () => {
    const { repo, vaultDir, env } = makeGitVault();
    fs.mkdirSync(path.join(vaultDir, 'log.md'));
    const before = repoFiles(repo);

    const result = promote(env, 'alpha', ...ARGS);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('promote refused: log.md cannot be read');
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
    expect(fs.readdirSync(path.join(vaultDir, 'tools')).filter((name) => name.startsWith('.'))).toEqual([]);
  });
});

describe('what promote writes', () => {
  test('stays within the closed feature list and is a fixed point of the round trip', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });

    expect(promote(env, 'alpha', ...ARGS).exitCode).toBe(0);
    expect(promote(env, 'gamma', '--probe', 'http://localhost:8080/health', '--evidence', 'config:~/.mcp.json#gamma', '--attest', '--', 'gamma', '--help').exitCode).toBe(0);

    const roundTrip = (markdown: string) => htmlToMarkdown(markdownToHtml(markdown));
    for (const file of ['tools/alpha.md', 'tools/gamma.md']) {
      const markdown = readNote(vaultDir, file);
      expect(checkFeatureList(markdown)).toEqual([]);
      expect(roundTrip(markdown)).toBe(markdown);
    }
    // The serialiser puts a wikilink inside a list item on a line of its own
    // (ticket 16 met the same), so the log keeps its meaning and settles after
    // one pass, but is not a byte fixed point.
    const log = readNote(vaultDir, 'log.md');
    expect(checkFeatureList(log)).toEqual([]);
    expect(readMeaning(roundTrip(log))).toEqual(readMeaning(log));
    expect(roundTrip(roundTrip(log))).toBe(roundTrip(log));
  });
});
