// A fixture repo for the move commands: a matrix snapshot, a vault generated
// from it and a partner list, all committed in a temp git repo, with the git
// author email set in the repo's own config.
import fs from 'node:fs';
import path from 'node:path';
import { runCli } from '@/engine/cli';
import { commitAll, git } from './fixture-roadmap';
import { type FixtureMatrix, makeRepo } from './fixture-vault';

export const PARTNER_EMAIL = 'ada@example.invalid';
export const TODAY = '2026-12-02';

/** The partner list of the fixture: one handle with two emails, one other handle. */
export const PARTNERS = {
  version: 1,
  partners: {
    ada: [PARTNER_EMAIL, 'ada.second@example.invalid'],
    bob: ['bob@example.invalid'],
  },
};

/** The vocabulary's kind families, enough for every presence rule. */
export const VOCABULARY = {
  kind: {
    'Library or framework': ['Library'],
    'MCP server': ['MCP server'],
    'App or CLI': ['CLI', 'App (self-hosted)', 'Agent runtime'],
    'Platform or infrastructure': ['Database'],
    'Feature or capability': ['Messaging gateway'],
    Model: ['Model'],
  },
};

export type GitVault = {
  repo: string;
  vaultDir: string;
  env: Record<string, string>;
  head: string;
};

/** A committed repo holding a snapshot of `matrix`, the vault generated from it and the partner list. */
export function makeGitVault(matrix: FixtureMatrix = {}, email: string = PARTNER_EMAIL): GitVault {
  const { vaultDir, env: repoEnv, snapshotDir } = makeRepo({
    ...matrix,
    raw: { vocabulary: `${JSON.stringify(VOCABULARY)}\n`, ...matrix.raw },
  });
  const repo = path.dirname(snapshotDir);
  const partnersFile = path.join(repo, 'partners.json');
  fs.writeFileSync(partnersFile, `${JSON.stringify(PARTNERS, null, 2)}\n`);
  const env = { ...repoEnv, AGENTIC_OS_PARTNERS_FILE: partnersFile, AGENTIC_OS_TODAY: TODAY };
  const generated = runCli(['generate'], env);
  if (generated.exitCode !== 0) throw new Error(`the fixture vault was not generated: ${generated.stderr}`);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Fixture partner');
  git(repo, 'config', 'user.email', email);
  const head = commitAll(repo, 'Generate the vault');
  return { repo, vaultDir, env, head };
}
