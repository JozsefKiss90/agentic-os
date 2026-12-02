// Generates a vault from the snapshot committed in this repo, into a temp
// folder. It pins no count: the snapshot is the only source of the numbers.
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { parseNote, readMatrix, readToolNoteFiles } from '@/engine/read';
import { TOOL_NOTE_GENERATOR_KEYS, toolNoteSchema } from '@/engine/schema/tool-note';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';

afterAll(removeTempDirs);

const snapshotDir = path.resolve(__dirname, '..', 'matrix-snapshot');

describe('a vault generated from the committed matrix snapshot', () => {
  const vaultDir = path.join(makeTempDir('repo'), 'vault');
  const env = { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir, AGENTIC_OS_VAULT_DIR: vaultDir };
  const first = runCli(['generate'], env);

  test('passes matrix validation and has one tool note per tool, named by its id', () => {
    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    const matrix = readMatrix(snapshotDir);
    if (!matrix.ok) throw new Error(matrix.problems.join('\n'));
    expect(matrix.matrix.tools.length).toBeGreaterThan(0);
    expect(readToolNoteFiles(vaultDir).map((file) => file.id)).toEqual(matrix.matrix.tools.map((tool) => tool.id).sort());
  });

  test('every note reads back through the tool note schema, in normal form, as catalogued', () => {
    for (const file of readToolNoteFiles(vaultDir)) {
      const parsed = parseNote(file.source);
      if (!parsed.ok) throw new Error(`${file.path}: ${parsed.problem}`);
      const frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
      const note = toolNoteSchema.safeParse(frontmatter);
      expect(note.error?.issues, file.path).toBeUndefined();
      expect(Object.keys(frontmatter), file.path).toEqual([...TOOL_NOTE_GENERATOR_KEYS, 'status']);
      expect(note.data?.id, file.path).toBe(file.id);
      expect(note.data?.status, file.path).toBe('catalogued');
      // Lists are in block style, apart from the empty list, which has no block form.
      expect(file.source, file.path).not.toMatch(/^[a-z_]+: \[.+\]$/m);
      expect(file.source.match(/^<!-- generated:(start|end) -->$/gm), file.path).toEqual([
        '<!-- generated:start -->',
        '<!-- generated:end -->',
      ]);
    }
  });

  test('is not changed by a second run or a check', () => {
    const before = readTree(vaultDir);

    expect(runCli(['generate', '--check'], env).stdout).toContain('A run would change nothing.');
    expect(runCli(['generate'], env).stdout).toContain('Nothing changed.');
    expect(readTree(vaultDir)).toEqual(before);
  });
});
