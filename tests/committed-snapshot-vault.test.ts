// The vault generated from the snapshot committed in this repo: generated again
// into a temp folder, and as committed under vault/. It pins no count: the
// snapshot is the only source of the numbers.
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import type { z } from 'zod';
import { runCli } from '@/engine/cli';
import {
  FREE_NOTES_FOLDER,
  INDEX_FILE,
  NOTE_FOLDERS,
  parseNote,
  readMatrix,
  readNoteFiles,
  readRootFileNames,
  readToolNoteFiles,
} from '@/engine/read';
import {
  CLUSTER_NOTE_KEYS,
  NEED_NOTE_KEYS,
  TIER_NOTE_KEYS,
  clusterNoteSchema,
  needNoteSchema,
  tierNoteSchema,
} from '@/engine/schema/place-notes';
import { TOOL_NOTE_GENERATOR_KEYS, toolNoteSchema } from '@/engine/schema/tool-note';
import { checkFeatureList, htmlToMarkdown, markdownToHtml, readMeaning } from '@/engine/translate';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';

afterAll(removeTempDirs);

const root = path.resolve(__dirname, '..');
const snapshotDir = path.join(root, 'matrix-snapshot');
const committedVault = path.join(root, 'vault');

/** Each folder of generated notes, with the schema its notes are read through and their keys in normal form. */
const SCHEMAS: Record<keyof typeof NOTE_FOLDERS, { schema: z.ZodType; keys: readonly string[] }> = {
  tool: { schema: toolNoteSchema, keys: [...TOOL_NOTE_GENERATOR_KEYS, 'status'] },
  cluster: { schema: clusterNoteSchema, keys: CLUSTER_NOTE_KEYS },
  tier: { schema: tierNoteSchema, keys: TIER_NOTE_KEYS },
  need: { schema: needNoteSchema, keys: NEED_NOTE_KEYS },
};

describe('a vault generated from the committed matrix snapshot', () => {
  const vaultDir = path.join(makeTempDir('repo'), 'vault');
  const env = { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir, AGENTIC_OS_VAULT_DIR: vaultDir };
  const first = runCli(['generate'], env);

  test('passes matrix validation and has one note per tool, cluster, tier and need, named by its id', () => {
    expect(first.stderr).toBe('');
    expect(first.exitCode).toBe(0);
    const read = readMatrix(snapshotDir);
    if (!read.ok) throw new Error(read.problems.join('\n'));
    const { matrix } = read;
    expect(matrix.tools.length).toBeGreaterThan(0);
    const ids = (items: { id: string }[]) => items.map((item) => item.id).sort();
    expect(readToolNoteFiles(vaultDir).map((file) => file.id)).toEqual(ids(matrix.tools));
    expect(readNoteFiles(vaultDir, NOTE_FOLDERS.cluster).map((file) => file.id)).toEqual(ids(matrix.clusters));
    expect(readNoteFiles(vaultDir, NOTE_FOLDERS.tier).map((file) => file.id)).toEqual(ids(matrix.tiers));
    expect(readNoteFiles(vaultDir, NOTE_FOLDERS.need).map((file) => file.id)).toEqual(ids(matrix.needs));
    expect(fs.existsSync(path.join(vaultDir, INDEX_FILE))).toBe(true);
  });

  test('every note reads back through its schema, in normal form; a tool note as catalogued', () => {
    for (const [kind, folder] of Object.entries(NOTE_FOLDERS) as [keyof typeof NOTE_FOLDERS, string][]) {
      for (const file of readNoteFiles(vaultDir, folder)) {
        const parsed = parseNote(file.source);
        if (!parsed.ok) throw new Error(`${file.path}: ${parsed.problem}`);
        const frontmatter = Object.fromEntries(parsed.note.entries.map((entry) => [entry.key, entry.value]));
        const note = SCHEMAS[kind].schema.safeParse(frontmatter);
        expect(note.error?.issues, file.path).toBeUndefined();
        expect(Object.keys(frontmatter), file.path).toEqual(SCHEMAS[kind].keys);
        expect(frontmatter.type, file.path).toBe(kind);
        expect(frontmatter.id, file.path).toBe(file.id);
        if (kind === 'tool') expect(frontmatter.status, file.path).toBe('catalogued');
        // Lists are in block style, apart from the empty list, which has no block form.
        expect(file.source, file.path).not.toMatch(/^[a-z_]+: \[.+\]$/m);
        expect(file.source.match(/^<!-- generated:(start|end) -->$/gm), file.path).toEqual([
          '<!-- generated:start -->',
          '<!-- generated:end -->',
        ]);
      }
    }
  });

  test('is not changed by a second run or a check', () => {
    const before = readTree(vaultDir);

    expect(runCli(['generate', '--check'], env).stdout).toContain('A run would change nothing.');
    expect(runCli(['generate'], env).stdout).toContain('Nothing changed.');
    expect(readTree(vaultDir)).toEqual(before);
  });
});

describe('the committed vault', () => {
  test('is what the generator makes of the committed snapshot', () => {
    const env = { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir, AGENTIC_OS_VAULT_DIR: committedVault };

    const check = runCli(['generate', '--check'], env);

    expect(check.stderr).toBe('');
    expect(check.stdout).toContain('A run would change nothing.');
    expect(check.stdout).not.toContain('not in the snapshot');
  });

  test('commits only the Obsidian settings the note schema depends on', () => {
    const settings = JSON.parse(fs.readFileSync(path.join(committedVault, '.obsidian', 'app.json'), 'utf8'));

    expect(settings).toEqual({
      // Links are wikilinks.
      useMarkdownLinks: false,
      // A new link is the bare id, which is unique across the vault.
      newLinkFormat: 'shortest',
      // A note made in Obsidian is a free note.
      newFileLocation: 'folder',
      newFileFolderPath: FREE_NOTES_FOLDER,
    });
    // The folder is there on a fresh clone, so Obsidian has somewhere to put a new note.
    expect(fs.statSync(path.join(committedVault, FREE_NOTES_FOLDER)).isDirectory()).toBe(true);
  });

  // Every markdown file of the vault: the index and any other file at its root, every generated note and every free note.
  const notes = [
    ...readRootFileNames(committedVault),
    ...[...Object.values(NOTE_FOLDERS), FREE_NOTES_FOLDER].flatMap((folder) => readNoteFiles(committedVault, folder).map((file) => file.path)),
  ];

  test('passes lint with no error', () => {
    const env = { AGENTIC_OS_MATRIX_SNAPSHOT_DIR: snapshotDir, AGENTIC_OS_VAULT_DIR: committedVault };

    const result = runCli(['lint'], env);

    expect(result.stderr).toBe('');
    expect(result.stdout).toMatch(/^0 errors, /m);
    expect(result.exitCode).toBe(0);
  });

  test('has notes to check, the index among them', () => {
    expect(notes).toContain(INDEX_FILE);
    expect(notes.length).toBeGreaterThan(1);
  });

  // The round trip of the translate functions, as tests/round-trip.property.test.ts states it.
  test.each(notes)('%s passes the round trip', (note) => {
    const markdown = fs.readFileSync(path.join(committedVault, note), 'utf8');
    const normalise = (text: string): string => htmlToMarkdown(markdownToHtml(text));

    expect(checkFeatureList(markdown)).toEqual([]);
    const once = normalise(markdown);
    expect(normalise(once)).toBe(once);
    expect(readMeaning(once)).toEqual(readMeaning(markdown));
  });
});
