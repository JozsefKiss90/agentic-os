// "Every read of the matrix snapshot or the vault goes through the read module."
// The rule is about where code lives, so this test reads the engine's source:
// outside engine/read, no file opens a file or lists a folder.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const engineDir = path.resolve(__dirname, '..', 'engine');
const readDir = path.join(engineDir, 'read');

const READS = /\b(readFileSync|readdirSync|readFile|readdir|opendirSync|opendir|openSync|createReadStream|readSync)\b|node:fs\/promises/;

describe('the read module', () => {
  test('is the only part of the engine that reads a file or lists a folder', () => {
    const offenders = fs
      .readdirSync(engineDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => path.join(entry.parentPath, entry.name))
      .filter((file) => !file.startsWith(readDir + path.sep))
      .filter((file) => READS.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.relative(engineDir, file));

    expect(offenders).toEqual([]);
  });
});
