// The obsidian-help vault is a corpus of real Obsidian notes, most of them far
// outside the feature list. The parse and the feature-list check must get
// through every one of them without throwing.
//
// The vault is not part of this repo. Clone it somewhere else and name the
// folder in AGENTIC_OS_OBSIDIAN_HELP_DIR; without it the tests are skipped.
//
//   git clone --depth 1 https://github.com/obsidianmd/obsidian-help /tmp/obsidian-help
//   AGENTIC_OS_OBSIDIAN_HELP_DIR=/tmp/obsidian-help npx vitest run tests/obsidian-help-corpus.test.ts
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkFeatureList, htmlToMarkdown, markdownToHtml } from '@/engine/translate';

const vault = process.env.AGENTIC_OS_OBSIDIAN_HELP_DIR;

function markdownFiles(folder: string): string[] {
  return fs
    .readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

describe.skipIf(!vault)('the obsidian-help vault', () => {
  const files = vault ? markdownFiles(vault) : [];

  test('is there, with notes in it', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  test('never crashes the parse or the feature-list check', () => {
    const crashes: string[] = [];
    let withFindings = 0;
    for (const file of files) {
      try {
        const findings = checkFeatureList(fs.readFileSync(file, 'utf8'));
        for (const finding of findings) {
          expect(finding.line).toBeGreaterThan(0);
          expect(finding.column).toBeGreaterThan(0);
        }
        if (findings.length > 0) withFindings += 1;
      } catch (error) {
        crashes.push(`${path.relative(vault ?? '', file)}: ${String(error)}`);
      }
    }

    expect(crashes).toEqual([]);
    // A sanity check on the corpus: real Obsidian notes do use what the list leaves out.
    expect(withFindings).toBeGreaterThan(0);
  }, 600_000);

  test('never crashes the translation to HTML and back', () => {
    const crashes: string[] = [];
    for (const file of files) {
      try {
        htmlToMarkdown(markdownToHtml(fs.readFileSync(file, 'utf8')));
      } catch (error) {
        crashes.push(`${path.relative(vault ?? '', file)}: ${String(error)}`);
      }
    }

    expect(crashes).toEqual([]);
  }, 600_000);
});
