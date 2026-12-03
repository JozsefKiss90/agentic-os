// The copy of the Obelisk tokens in design/obelisk-tokens.json against the
// front matter of the roadmap repo's DESIGN.md, their source.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { DESIGN_MD_ENV, OBELISK_TOKENS, tokenDifferences } from '@/design/obelisk-tokens';

const DESIGN_MD = [
  '---',
  'name: A map',
  'colors:',
  '  accent: "#4DF0B4"',
  '  stage: "#0D0D0E"',
  'rounded:',
  '  none: "0px"',
  '---',
  '',
  '# Design System',
  '',
  'Prose the check ignores.',
  '',
].join('\n');

const COPY = { name: 'A map', colors: { accent: '#4DF0B4', stage: '#0D0D0E' }, rounded: { none: '0px' } };

describe('tokenDifferences', () => {
  test('finds none when the copy holds the front matter, whatever the prose says', () => {
    expect(tokenDifferences(DESIGN_MD, COPY)).toEqual([]);
  });

  test('names a token whose value differs', () => {
    const changed = DESIGN_MD.replace('#4DF0B4', '#00FFAB');
    expect(tokenDifferences(changed, COPY)).toEqual(['colors.accent is "#00FFAB" in DESIGN.md and "#4DF0B4" in the copy']);
  });

  test('names a token DESIGN.md has and the copy lacks, and one the copy has and DESIGN.md lacks', () => {
    const added = DESIGN_MD.replace('  stage: "#0D0D0E"', '  stage: "#0D0D0E"\n  count: "#F5C842"');
    expect(tokenDifferences(added, COPY)).toEqual(['colors.count is "#F5C842" in DESIGN.md and missing from the copy']);
    const removed = DESIGN_MD.replace('  stage: "#0D0D0E"\n', '');
    expect(tokenDifferences(removed, COPY)).toEqual(['colors.stage is missing from DESIGN.md and "#0D0D0E" in the copy']);
  });

  test('says so when DESIGN.md has no front matter', () => {
    expect(tokenDifferences('# Design System\n', COPY)).toEqual(['DESIGN.md has no front matter to hold the tokens']);
  });
});

// The roadmap repo is a sibling checkout, not part of this repo, and CI checks
// out this repo alone. So the copy is compared with the real DESIGN.md only
// when AGENTIC_OS_DESIGN_MD names it: `npm run check-tokens` sets it to
// ../roadmap/DESIGN.md. Without it this test is skipped, and its title says why.
const designMd = process.env[DESIGN_MD_ENV];
describe('the committed copy', () => {
  test.skipIf(!designMd)(
    designMd ? `matches ${designMd}` : `against the roadmap repo's DESIGN.md: skipped, ${DESIGN_MD_ENV} is not set (run npm run check-tokens)`,
    () => {
      const file = path.resolve(designMd as string);
      expect(fs.existsSync(file), `${file} does not exist`).toBe(true);
      expect(tokenDifferences(fs.readFileSync(file, 'utf8'), OBELISK_TOKENS.tokens)).toEqual([]);
    },
  );
});
