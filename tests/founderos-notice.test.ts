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

/** Jarvis's own parts of the kit, written here; a file in it copied or adapted from FounderOS is listed below. */
const JARVIS = 'components/g/jarvis';

/** The files in components/g/jarvis/ copied or adapted from FounderOS. */
const COPIED_INTO_JARVIS = [
  'components/g/jarvis/useSvgCamera.ts',
  'components/g/jarvis/galaxy-layout.ts',
  'components/g/jarvis/Galaxy.tsx',
  'components/g/jarvis/SkillsCatalogue.tsx',
  'components/g/jarvis/brain-ring.ts',
  'components/g/jarvis/BrainRadial.tsx',
];

/**
 * The server halves of the lower row, adapted from FounderOS: Usage's reader
 * and answer, the skills catalogue's answer, and the brain observatory's from
 * the gbrain connector.
 */
const COPIED_INTO_ENGINE = [
  'engine/read/agent-transcripts.ts',
  'engine/routes/usage.ts',
  'engine/read/skills-folder.ts',
  'engine/routes/skills.ts',
  'engine/read/brain-store.ts',
  'engine/brain/brain-graph.ts',
  'engine/brain/radial.ts',
];

/** The routes adapted from FounderOS. */
const COPIED_INTO_APP = ['app/api/skills/[id]/route.ts'];

/** The copied files: the kit's folders hold nothing else, but for Jarvis's own folder. */
const COPIED = [
  ...filesIn('components/g').filter((file) => !file.startsWith(`${JARVIS}/`)),
  ...COPIED_INTO_JARVIS,
  ...COPIED_INTO_ENGINE,
  ...filesIn('components/ui'),
  ...filesIn('lib'),
  ...COPIED_INTO_APP,
  'app/g-kit.css',
  'app/g-kit-base.css',
  'tailwind.config.ts',
];

test('every copied file names FounderOS, its commit and the MIT licence in its header', () => {
  expect(COPIED.length).toBeGreaterThanOrEqual(60);
  const without = COPIED.filter((file) => {
    const head = fs.readFileSync(path.join(ROOT, file), 'utf8').slice(0, 600);
    return !(/(Copied|Adapted) from FounderOS/.test(head) && head.includes('e26392c') && head.includes('MIT licence') && head.includes('THIRD-PARTY-NOTICES.md'));
  });
  expect(without).toEqual([]);
});

test("a file in Jarvis's own folder that names FounderOS is one of the listed copies", () => {
  const naming = filesIn(JARVIS).filter((file) => fs.readFileSync(path.join(ROOT, file), 'utf8').slice(0, 600).includes('from FounderOS'));
  expect(naming.sort()).toEqual([...COPIED_INTO_JARVIS].sort());
});

test("the licence notices list by name each copied file outside the kit's folders: Usage's, the skills catalogue's and the brain observatory's", () => {
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  const named = [...COPIED_INTO_JARVIS, ...COPIED_INTO_ENGINE, ...COPIED_INTO_APP];
  expect(named).toEqual(expect.arrayContaining(['engine/read/agent-transcripts.ts', 'engine/routes/usage.ts', 'engine/read/skills-folder.ts', 'engine/routes/skills.ts', 'components/g/jarvis/SkillsCatalogue.tsx']));
  expect(named.filter((file) => !notices.includes(`\`${file}\``))).toEqual([]);
});

test('the licence notices name FounderOS with the MIT licence text, and the Geist fonts with the OFL', () => {
  const notices = fs.readFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), 'utf8');
  expect(notices).toContain('https://github.com/Bennettxai/FounderOS');
  expect(notices).toContain('Copyright (c) 2026 FounderOS');
  expect(notices).toContain('Permission is hereby granted, free of charge');
  expect(notices).toContain('Copyright 2024 The Geist Project Authors');
  expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
});
