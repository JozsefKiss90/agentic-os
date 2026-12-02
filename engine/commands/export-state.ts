// export-state --out <path>: write the tool state file for the roadmap repo.
//
// It refuses uncommitted changes in the vault, so the vault commit it records
// describes the notes it read, and it runs lint first and writes nothing on an
// error, so a broken vault is never exported. A file whose bytes would not
// change is left alone, so a second export changes no byte.
import path from 'node:path';
import { type CommandResult, type Env, count } from '../core/command-result';
import { serialiseToolState, toolState, toolStateEntries } from '../note/tool-state';
import {
  type MatrixRead,
  matrixSnapshotDir,
  moveLogBase,
  partnersFile,
  readKindFamilies,
  readMatrix,
  vaultDir,
} from '../read';
import { readFileToReplace, readToolNotes, readVaultChanges, readVaultCommit } from '../read/tool-state';
import { writeFiles } from '../core/write-files';
import { lintVault } from './lint';
import { parseFlags } from './move';

export const EXPORT_STATE_USAGE = 'Usage: export-state --out <path>';

/** How many changed paths a refusal lists before it only counts the rest. */
const LISTED_CHANGES = 10;

function refuse(problem: string): CommandResult {
  return { exitCode: 1, stdout: '', stderr: `export-state refused: ${problem}\nNothing was written.\n` };
}

function usage(problem: string): CommandResult {
  return { exitCode: 2, stdout: '', stderr: `export-state: ${problem}\n${EXPORT_STATE_USAGE}\n` };
}

export function exportState(args: string[], env: Env = process.env): CommandResult {
  const flags = parseFlags(args, ['--out'], []);
  if ('problem' in flags) return usage(flags.problem);
  const [unknown] = flags.positionals;
  if (unknown !== undefined) return usage(`it does not know "${unknown}".`);
  const outArg = flags.values.get('--out');
  if (outArg === undefined || outArg === '') return usage('it needs --out and the path of the file to write.');
  const out = path.resolve(outArg);

  const vault = vaultDir(env);
  const changes = readVaultChanges(vault);
  if (changes === null) return refuse(`the vault at ${vault} is not in a git checkout, so no commit describes it.`);
  if (changes.length > 0) {
    const listed = changes.slice(0, LISTED_CHANGES).map((line) => `  ${line}`);
    if (changes.length > LISTED_CHANGES) listed.push(`  and ${changes.length - LISTED_CHANGES} more`);
    return refuse(`the vault at ${vault} has uncommitted changes, so no commit describes its notes:\n${listed.join('\n')}\nCommit them first.`);
  }
  const vaultCommit = readVaultCommit(vault);
  if (vaultCommit === null) return refuse(`the vault at ${vault} has no commit yet.`);

  const snapshotDir = matrixSnapshotDir(env);
  let read: MatrixRead;
  let families: Map<string, string>;
  try {
    read = readMatrix(snapshotDir);
    families = readKindFamilies(snapshotDir);
  } catch (error) {
    return refuse((error as Error).message);
  }
  if (!read.ok) return refuse(`the matrix snapshot of roadmap commit ${read.roadmapCommit} fails matrix validation; run lint to see why.`);

  const base = moveLogBase(vault);
  const report = lintVault(read.matrix, vault, {
    moveLogBase: 'commit' in base ? base.commit : null,
    partnersFile: partnersFile(env),
    kindFamilies: families,
  });
  if (report.errors.length > 0) {
    const listed = report.errors.map((error) => `  ${error.path}: ${error.message}`).join('\n');
    return refuse(`lint reports ${count(report.errors.length, 'error')}, and a vault with an error is never exported:\n${listed}`);
  }

  const entries = toolStateEntries(readToolNotes(vault), families);
  if ('problems' in entries) return refuse(`the tool state cannot be built:\n${entries.problems.map((p) => `  ${p}`).join('\n')}`);
  const text = serialiseToolState(toolState(entries.tools, vaultCommit, read.matrix.roadmapCommit));

  const held = Object.keys(entries.tools).length;
  const what = `${count(held, 'tool')} that ${held === 1 ? 'holds' : 'hold'} state, at vault commit ${vaultCommit} and matrix commit ${read.matrix.roadmapCommit}`;
  if (readFileToReplace(out) === text) {
    return { exitCode: 0, stdout: `${out} already lists ${what}. Nothing changed.\n`, stderr: '' };
  }
  try {
    writeFiles(path.dirname(out), [{ path: path.basename(out), content: text }], 'export-state');
  } catch (error) {
    return refuse(`${out} could not be written: ${(error as Error).message}`);
  }
  return {
    exitCode: 0,
    stdout: `Wrote ${out}: ${what}.\nNothing is committed for you: review the change and commit it in the roadmap repo.\n`,
    stderr: '',
  };
}
