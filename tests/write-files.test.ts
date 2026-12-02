// Writing a command's files all or none: when a file cannot be put in place,
// the files already put in place are put back as they were.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { writeFiles } from '@/engine/core/write-files';

const dirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-files-'));
  dirs.push(dir);
  return dir;
}

function tree(dir: string): Record<string, string> {
  return Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const file = path.join(entry.parentPath, entry.name);
        return [path.relative(dir, file), fs.readFileSync(file, 'utf8')];
      }),
  );
}

describe('writeFiles', () => {
  test('writes every file', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'a.md'), 'old a\n');

    writeFiles(root, [{ path: 'a.md', content: 'new a\n' }, { path: 'sub/b.md', content: 'new b\n' }], 'test');

    expect(tree(root)).toEqual({ 'a.md': 'new a\n', 'sub/b.md': 'new b\n' });
  });

  test.each([
    ['the first file existed', true],
    ['the first file is new', false],
  ])('puts back the files already in place when a later one cannot be put in place (%s)', (_, existed) => {
    const root = tempDir();
    if (existed) fs.writeFileSync(path.join(root, 'a.md'), 'old a\n');
    fs.writeFileSync(path.join(root, 'b.md'), 'old b\n');
    const before = tree(root);
    const rename = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to) === path.join(root, 'b.md') && String(from).endsWith('.tmp')) throw new Error('disk full');
      rename(from, to);
    });

    expect(() => writeFiles(root, [{ path: 'a.md', content: 'new a\n' }, { path: 'b.md', content: 'new b\n' }], 'test')).toThrow(
      'disk full',
    );

    expect(tree(root)).toEqual(before);
  });

  test('a copy aside that cannot be removed once every file is in place does not fail the write', () => {
    const root = tempDir();
    fs.writeFileSync(path.join(root, 'a.md'), 'old a\n');
    const rm = fs.rmSync;
    vi.spyOn(fs, 'rmSync').mockImplementation((file, options) => {
      if (String(file).endsWith('.bak')) throw new Error('EACCES: permission denied');
      rm(file, options);
    });

    expect(() => writeFiles(root, [{ path: 'a.md', content: 'new a\n' }], 'test')).not.toThrow();

    expect(fs.readFileSync(path.join(root, 'a.md'), 'utf8')).toBe('new a\n');
  });
});
