// Running git for a command: in the repo a command names and no other, also
// when the command runs inside a hook, and without taking a lock there.
import { execFileSync } from 'node:child_process';

/**
 * The variables that tie a git process to one repo: git's own list, as printed
 * by `git rev-parse --local-env-vars`. git sets them for hooks, for
 * `git rebase --exec` and for `!` aliases, and they win over `-C`.
 */
const GIT_REPO_ENV_VARS = [
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_CONFIG',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY',
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_PREFIX',
  'GIT_SHALLOW_FILE',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
];

/**
 * The caller's environment without the variables that name a repo, so git reads
 * the checkout `-C` names and no other, also when the command runs inside a hook.
 */
function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
  for (const name of GIT_REPO_ENV_VARS) delete env[name];
  return env;
}

/** Runs git in the checkout; null when git exits non-zero. Never takes a lock there. */
export function git(checkout: string, args: string[]): Buffer | null {
  try {
    return execFileSync('git', ['-C', checkout, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: gitEnv(),
      maxBuffer: 256 * 1024 * 1024,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('git is not installed or not on PATH');
    return null;
  }
}
