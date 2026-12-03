// Every file copied from FounderOS keeps the MIT notice, and the repo's
// licence notices name FounderOS with its licence text.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

/** Every file under `dir`, at any depth. */
function filesIn(dir: string): string[] {
  return fs
    .readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)));
}

/** Jarvis's own parts, added to the kit: written here, not copied. */
const JARVIS_PARTS = path.join('components', 'g', 'jarvis') + path.sep;

/** The copied files: the kit's folders hold nothing else but Jarvis's own parts. */
const COPIED = [
  ...filesIn('components/g').filter((file) => !file.startsWith(JARVIS_PARTS)),
  ...filesIn('components/ui'),
  ...filesIn('lib'),
  'app/g-kit.css',
  'app/g-kit-base.css',
  'tailwind.config.ts',
];

test('the kit folder keeps Jarvis\'s own parts apart, so they are not taken for copies', () => {
  expect(filesIn('components/g').some((file) => file.startsWith(JARVIS_PARTS))).toBe(true);
});

test('every copied file names FounderOS, its commit and the MIT licence in its header', () => {
  expect(COPIED.length).toBeGreaterThanOrEqual(60);
  const without = COPIED.filter((file) => {
    const head = fs.readFileSync(path.join(ROOT, file), 'utf8').slice(0, 600);
    return !(head.includes('Copied from FounderOS') && head.includes('e26392c') && head.includes('MIT licence') && head.includes('THIRD-PARTY-NOTICES.md'));
  });
  expect(without).toEqual([]);
});

test('the licence notices name FounderOS with the MIT licence text, and the Geist fonts with the OFL', () => {
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  expect(notices).toContain('https://github.com/Bennettxai/FounderOS');
  expect(notices).toContain('Copyright (c) 2026 FounderOS');
  expect(notices).toContain('Permission is hereby granted, free of charge');
  expect(notices).toContain('Copyright 2024 The Geist Project Authors');
  expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
});
