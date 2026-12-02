// Builds a small roadmap checkout (a real git repo) in a temp folder, so command
// tests never read the real roadmap repo.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FIXTURE_INPUTS: Record<string, string> = {
  'tool-matrix.csv': 'id,Name\nalpha,Alpha\nbeta,"Beta, the second"\n',
  'clusters.json': '{"clusters":[{"id":"c1"}]}\n',
  'needs.json': '{"needs":[{"id":"n1"}]}\n',
  'overlaps.json': '{"groups":[["alpha","beta"]]}\n',
  'vocabulary.json': '{"kind":["tool"]}\n',
};

const tempDirs: string[] = [];

export function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `agentic-os-${prefix}-`));
  tempDirs.push(dir);
  return dir;
}

export function removeTempDirs(): void {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The environment without any GIT_* variable. git sets GIT_DIR, GIT_WORK_TREE
 * and GIT_INDEX_FILE for hooks, and with them a fixture command would write
 * into the repo the hook runs for instead of its own temp folder.
 */
function envWithoutGit(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith('GIT_')) delete env[name];
  }
  return env;
}

/** Runs git in the fixture checkout, cut off from the machine's git config and from any outside repo. */
export function git(checkout: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...envWithoutGit(),
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    },
  }).trim();
}

export function writeInput(checkout: string, name: string, content: string): void {
  const dir = path.join(checkout, 'tool-discovery');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content);
}

export function commitAll(checkout: string, message: string): string {
  git(checkout, 'add', '-A');
  git(checkout, 'commit', '-q', '-m', message);
  return git(checkout, 'rev-parse', 'HEAD');
}

/** A committed, clean roadmap checkout holding the five matrix inputs. */
export function makeRoadmapCheckout(
  inputs: Record<string, string> = FIXTURE_INPUTS,
): { checkout: string; commit: string } {
  const checkout = makeTempDir('roadmap');
  git(checkout, 'init', '-q', '-b', 'main');
  for (const [name, content] of Object.entries(inputs)) {
    writeInput(checkout, name, content);
  }
  // A file the snapshot must not take.
  writeInput(checkout, 'README.md', '# tool-discovery\n');
  const commit = commitAll(checkout, 'Add the matrix inputs');
  return { checkout, commit };
}

/** Every file under a folder with its bytes, for "nothing changed" checks. */
export function readTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = path.join(entry.parentPath, entry.name);
    out[path.relative(dir, full)] = fs.readFileSync(full, 'latin1');
  }
  return out;
}
