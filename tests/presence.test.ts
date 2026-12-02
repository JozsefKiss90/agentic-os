import { afterEach, describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runCli } from '@/engine/cli';
import { git, readTree, removeTempDirs } from './fixture-roadmap';
import { makeGitVault } from './fixture-git-vault';
import { readNote, row } from './fixture-vault';

afterEach(removeTempDirs);

function run(env: Record<string, string>, ...argv: string[]) {
  return runCli(argv, env);
}

/** Every file in the fixture repo but git's own, for "nothing was written" checks. */
function repoFiles(repo: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readTree(repo)).filter(([file]) => !file.startsWith('.git/')));
}

const GAMMA = row({ ID: 'gamma', Tool: 'Gamma', Kind: 'MCP server', Capability: 'Serves gamma' });

const ARGS = ['--evidence', 'path:/usr/lib/x', '--attest', '--', 'x', '--version'];

describe('presence sets the override', () => {
  test('on a catalogued tool, in normal-form position, with no move log line', () => {
    const { repo, vaultDir, env, head } = makeGitVault();
    const before = readNote(vaultDir, 'tools/alpha.md');

    const result = run(env, 'presence', 'alpha', 'standing');

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(before.replace('status: catalogued\n', 'status: catalogued\npresence: standing\n'));
    expect(repoFiles(repo)['vault/log.md']).toBeUndefined();
    expect(git(repo, 'rev-parse', 'HEAD')).toBe(head);
  });

  test('a second run with the same value changes no byte', () => {
    const { repo, env } = makeGitVault();
    expect(run(env, 'presence', 'alpha', 'standing').exitCode).toBe(0);
    const before = repoFiles(repo);

    const result = run(env, 'presence', 'alpha', 'standing');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('already');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('replaces an override that is there', () => {
    const { vaultDir, env } = makeGitVault();
    expect(run(env, 'presence', 'alpha', 'standing').exitCode).toBe(0);

    expect(run(env, 'presence', 'alpha', 'triggered').exitCode).toBe(0);

    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('status: catalogued\npresence: triggered\n---');
  });

  test('making an implemented tool standing takes its probe or declared activity', () => {
    const { vaultDir, env } = makeGitVault();
    expect(run(env, 'promote', 'alpha', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'alpha', 'standing', '--probe', 'port:9000');

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toContain('usable_on: 2026-12-02\npresence: standing\nprobe: "port:9000"\nmoved_by: ada\n');
    const lint = run(env, 'lint');
    expect(lint.exitCode).toBe(0);
    // 0 findings too: the note presence writes is in normal form (ticket 20).
    expect(lint.stdout).toContain('0 errors, 0 findings');
  });

  test('making an implemented standing tool triggered removes its probe, and says so', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'promote', 'gamma', '--probe', 'port:8080', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'gamma', 'triggered');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Removed probe');
    const note = readNote(vaultDir, 'tools/gamma.md');
    expect(note).toContain('usable_on: 2026-12-02\npresence: triggered\nmoved_by: ada\n');
    expect(note).not.toContain('probe');
    const lint = run(env, 'lint');
    expect(lint.stdout).toContain('0 errors, 0 findings');
  });
});

describe('presence reports what it did', () => {
  test('setting a value names it, the partner and the file, and leaves the commit to the partner', () => {
    const { vaultDir, env } = makeGitVault();

    const result = run(env, 'presence', 'alpha', 'standing');

    expect(result.stdout).toBe(
      `Set the presence of alpha to standing, as ada.\nWrote tools/alpha.md in ${vaultDir}.\nNothing is committed for you: review the change and commit it.\n`,
    );
  });

  test('clearing an override says what the tool is now, from its kind family', () => {
    const { env } = makeGitVault();
    expect(run(env, 'presence', 'alpha', 'standing').exitCode).toBe(0);

    const result = run(env, 'presence', 'alpha', '--clear');

    expect(result.stdout).toMatch(/^Cleared the presence override of alpha; it is triggered, from its kind family, as ada\.\n/);
  });

  test('a run that changes nothing says the value it already has', () => {
    const { env } = makeGitVault();
    expect(run(env, 'presence', 'alpha', 'standing').exitCode).toBe(0);

    expect(run(env, 'presence', 'alpha', 'standing').stdout).toBe('alpha is already standing; nothing was changed.\n');
  });

  test('giving a standing tool the other activity replaces the one it had, and says so', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'promote', 'gamma', '--probe', 'port:8080', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'gamma', 'standing', '--active-declared', 'yes');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(
      'Removed probe ("port:8080") from gamma: a standing tool has exactly one of probe and active_declared.\nNothing is committed',
    );
    const note = readNote(vaultDir, 'tools/gamma.md');
    expect(note).toContain('active_declared: "yes"\n');
    expect(note).not.toContain('probe:');
  });

  test('making a standing tool with a declared activity triggered removes the declared activity, and says so', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'promote', 'gamma', '--active-declared', 'no', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'gamma', 'triggered');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Removed active_declared ("no") from gamma: a triggered tool takes neither a probe nor active_declared.\n');
    expect(readNote(vaultDir, 'tools/gamma.md')).not.toContain('active_declared');
  });
});

describe('presence --clear removes the override', () => {
  test('the note goes back to the derived presence', () => {
    const { vaultDir, env } = makeGitVault();
    const before = readNote(vaultDir, 'tools/alpha.md');
    expect(run(env, 'presence', 'alpha', 'standing').exitCode).toBe(0);

    const result = run(env, 'presence', 'alpha', '--clear');

    expect(result.exitCode).toBe(0);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(before);
  });

  test('a note with no override changes no byte', () => {
    const { repo, env } = makeGitVault();
    const before = repoFiles(repo);

    const result = run(env, 'presence', 'alpha', '--clear');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('has no presence override');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('clearing the override of an implemented tool that becomes standing takes its declared activity', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'presence', 'gamma', 'triggered').exitCode).toBe(0);
    expect(run(env, 'promote', 'gamma', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'gamma', '--clear', '--active-declared', 'yes');

    expect(result.exitCode).toBe(0);
    const note = readNote(vaultDir, 'tools/gamma.md');
    expect(note).toContain('usable_on: 2026-12-02\nactive_declared: "yes"\nmoved_by: ada\n');
    expect(note).not.toContain('presence:');
  });

  test('on a note with no override, a given activity is set and the output says no override was there', () => {
    const { vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'promote', 'gamma', '--probe', 'port:8080', ...ARGS).exitCode).toBe(0);

    const result = run(env, 'presence', 'gamma', '--clear', '--probe', 'port:9000');

    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('Cleared');
    expect(result.stdout).toContain('gamma has no presence override; it is standing, from its kind family. Set its probe to "port:9000"');
    expect(readNote(vaultDir, 'tools/gamma.md')).toContain('probe: "port:9000"\n');
  });
});

describe('presence refuses, and writes nothing', () => {
  test.each([
    ['a value that is not a presence', ['alpha', 'sometimes'], 'presence: must be standing or triggered'],
    ['an implemented tool made standing without an activity', ['alpha', 'standing'], 'needs a probe or active_declared'],
    ['both a probe and a declared activity', ['alpha', 'standing', '--probe', 'port:1', '--active-declared', 'yes'], 'not both'],
    ['an activity for a tool that stays triggered', ['alpha', 'triggered', '--probe', 'port:1'], 'takes neither a probe nor active_declared'],
    ['a malformed probe', ['alpha', 'standing', '--probe', '9000'], 'probe: must start with process:, port:, http: or file:'],
  ])('%s', (_, args, message) => {
    const { repo, env } = makeGitVault();
    expect(run(env, 'promote', 'alpha', ...ARGS).exitCode).toBe(0);
    const before = repoFiles(repo);

    const result = run(env, 'presence', ...args);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('Nothing was written.');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('an activity for a tool that is not implemented', () => {
    const { repo, env } = makeGitVault();
    const before = repoFiles(repo);

    const result = run(env, 'presence', 'alpha', 'standing', '--probe', 'port:1');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('only an implemented tool');
    expect(repoFiles(repo)).toEqual(before);
  });

  test('an identity not on the partner list', () => {
    const { repo, env } = makeGitVault();
    git(repo, 'config', 'user.email', 'mallory@example.invalid');
    const before = repoFiles(repo);

    const result = run(env, 'presence', 'alpha', 'standing');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('mallory@example.invalid is not on the partner list');
    expect(repoFiles(repo)).toEqual(before);
  });

  test.each([
    ['a probe on more than one line', ['alpha', 'standing', '--probe', 'port:1\nport:2'], '  - probe: must be on one line'],
    ['a declared activity that is not yes or no', ['alpha', 'standing', '--active-declared', 'maybe'], ' (yes or no)'],
  ])('%s', (_, args, message) => {
    const { repo, env } = makeGitVault();
    expect(run(env, 'promote', 'alpha', ...ARGS).exitCode).toBe(0);
    const before = repoFiles(repo);

    const result = run(env, 'presence', ...args);

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('the presence of alpha cannot be set with what was given:\n');
    expect(result.stderr).toContain(message);
    expect(repoFiles(repo)).toEqual(before);
  });

  test('every problem with what was given is listed, one per line', () => {
    const { env } = makeGitVault();

    const result = run(env, 'presence', 'alpha', 'sometimes', '--active-declared', 'maybe');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toMatch(
      /the presence of alpha cannot be set with what was given:\n {2}- presence: must be standing or triggered, and "sometimes" is neither\n {2}- .+ \(yes or no\)\n/,
    );
  });

  test('a standing tool whose note has both a probe and a declared activity', () => {
    const { repo, vaultDir, env } = makeGitVault({ rows: [row(), GAMMA] });
    expect(run(env, 'promote', 'gamma', '--probe', 'port:8080', ...ARGS).exitCode).toBe(0);
    const file = path.join(vaultDir, 'tools/gamma.md');
    fs.writeFileSync(file, readNote(vaultDir, 'tools/gamma.md').replace('probe: "port:8080"\n', 'probe: "port:8080"\nactive_declared: "yes"\n'));
    const before = repoFiles(repo);

    const result = run(env, 'presence', 'gamma', 'standing');

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(
      'gamma would be a standing tool, which has exactly one of probe and active_declared, and its note has both: give the one to keep with --probe or --active-declared.',
    );
    expect(repoFiles(repo)).toEqual(before);
  });

  test.each([
    [['presence'], 'it needs the id of the tool'],
    [['presence', 'alpha'], 'give standing, triggered or --clear'],
    [['presence', 'alpha', 'standing', '--clear'], 'give standing, triggered or --clear, not more than one'],
    [['presence', 'alpha', '--force'], 'it does not know "--force"'],
  ])('a wrong call %j exits with 2', (argv, message) => {
    const { env } = makeGitVault();

    const result = run(env, ...argv);

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(message);
  });
});
