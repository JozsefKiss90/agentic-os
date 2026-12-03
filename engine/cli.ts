// The engine's command line. Every command is run by hand: nothing here is
// called by a hook, a watcher or a schedule.
import type { CommandResult, Env } from './core/command-result';
import { generate } from './commands/generate';
import { lint } from './commands/lint';
import { syncMatrix } from './commands/sync-matrix';
import { promote } from './commands/promote';
import { retire } from './commands/retire';
import { presence } from './commands/presence';
import { normalise } from './commands/normalise';
import { prune } from './commands/prune';
import { exportState } from './commands/export-state';
import { exportSchemas } from './commands/export-schemas';
import { checkTokens, syncTokens } from './commands/tokens';

type Command = (args: string[], env: Env) => CommandResult;

const COMMANDS: Record<string, Command> = {
  generate,
  lint,
  'sync-matrix': syncMatrix,
  promote,
  retire,
  presence,
  normalise,
  prune,
  'export-state': exportState,
  'export-schemas': exportSchemas,
  'sync-tokens': syncTokens,
  'check-tokens': checkTokens,
};

export function runCli(argv: string[], env: Env = process.env): CommandResult {
  const [name, ...args] = argv;
  const command = name !== undefined && Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (command === undefined) {
    const problem = name === undefined ? 'No command given.' : `There is no command "${name}".`;
    return { exitCode: 2, stdout: '', stderr: `${problem}\nCommands: ${Object.keys(COMMANDS).join(', ')}\n` };
  }
  try {
    return command(args, env);
  } catch (error) {
    return { exitCode: 1, stdout: '', stderr: `${name} failed: ${(error as Error).message}\n` };
  }
}
