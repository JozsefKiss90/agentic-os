// The contrast check (design/contrast.ts), moved from the roadmap repo's
// framework-map/scripts/contrast.test.ts: the measuring, the blending, the
// contract and the findings on small token sets, then Jarvis's own rows.
import { describe, expect, it } from 'vitest';
import { checkContrast, parseColour, type ContrastRowSpec } from '@/design/contrast';
import { JARVIS_COLOURS, JARVIS_CONTRAST_ROWS, JARVIS_OWN_COLOURS, PAPER } from '@/design/jarvis-contrast-rows';

const COLOURS = {
  paper: '#ffffff',
  ink: '#000000',
  pale: '#eeeeee',
  veil: 'rgba(0, 0, 0, 0.5)',
  night: '#000000',
  chalk: '#ffffff',
};

const row = (spec: Partial<ContrastRowSpec>): ContrastRowSpec => ({ name: 'a mark', colour: 'ink', surface: 'paper', use: 'non-text', ...spec });
const check = (specs: ContrastRowSpec[], own: string[] = []) => checkContrast(specs, COLOURS, 'paper', own);

describe('parseColour', () => {
  it('reads #rrggbb and rgba() as the tokens write them, and nothing else', () => {
    expect(parseColour('#4DF0B4')).toEqual({ rgb: [77, 240, 180], alpha: 1 });
    expect(parseColour('rgba(0, 238, 27, 0.9)')).toEqual({ rgb: [0, 238, 27], alpha: 0.9 });
    expect(parseColour('mint')).toBeNull();
  });
});

describe('checkContrast', () => {
  it('measures a row against the surface it sits on and passes it', () => {
    const { rows, findings } = check([row({})]);

    expect(findings).toEqual([]);
    expect(rows[0]).toMatchObject({ colour: 'ink', surface: 'paper', use: 'non-text', minimum: 3, opacity: 1 });
    expect(rows[0]?.ratio).toBeCloseTo(21, 2);
  });

  it('measures on a dark surface the same way', () => {
    const { rows } = check([row({ colour: 'chalk', surface: 'night' })]);
    expect(rows[0]?.ratio).toBeCloseTo(21, 2);
  });

  it('blends a colour drawn at an opacity over its surface before measuring', () => {
    // Black at 50% on white is the grey 127.5, unrounded: 3.98:1.
    const { rows, findings } = check([row({ opacity: 0.5 })]);

    expect(findings).toEqual([]);
    expect(rows[0]?.ratio).toBeCloseTo(3.98, 2);
    expect(rows[0]?.opacity).toBe(0.5);
  });

  it('blends a translucent token the same way', () => {
    expect(check([row({ colour: 'veil' })]).rows[0]?.ratio).toBeCloseTo(3.98, 2);
  });

  it('flattens a translucent surface onto the paper first', () => {
    // The surface is grey 127.5 on white; black on it is 5.28:1.
    expect(check([row({ surface: 'veil' })]).rows[0]?.ratio).toBeCloseTo(5.28, 1);
  });

  it('reports a row that falls below the minimum for its use', () => {
    // #eeeeee on white is 1.16:1.
    expect(check([row({ name: 'a pale mark', colour: 'pale' })]).findings).toEqual(['a pale mark: `pale` as non-text is 1.16:1 on `paper`, below 3:1']);
  });

  it('holds text to 4.5:1 where a mark would pass at 3:1', () => {
    expect(check([row({ name: 'a grey word', opacity: 0.5, use: 'text' })]).findings).toEqual(['a grey word: `ink` at 0.5 as text is 3.98:1 on `paper`, below 4.5:1']);
  });

  it.each(['decorative', 'exception'] as const)('sets no minimum for a %s row, which says why', (use) => {
    expect(check([row({ colour: 'pale', use, why: 'it only groups' })]).findings).toEqual([]);
    expect(check([row({ colour: 'pale', use })]).findings).toEqual([`a mark: a ${use} row says why it has no minimum`]);
  });

  it('reports a colour or a surface the tokens lack, and an opacity out of range', () => {
    expect(check([row({ colour: 'mint', surface: 'slate' })]).findings).toEqual([
      'a mark: `mint` is not a colour token',
      'a mark: the surface `slate` is not a colour token',
    ]);
    expect(check([row({ opacity: 1.5 })]).findings).toEqual(['a mark: the opacity 1.5 is not a number from 0 to 1']);
  });

  it("reports one of Jarvis's own colours with no row", () => {
    expect(check([row({})], ['ink', 'chalk']).findings).toEqual(["`chalk` is one of Jarvis's own colours with no contrast row"]);
  });

  it('refuses a paper that is not an opaque token', () => {
    expect(checkContrast([row({})], COLOURS, 'veil').findings).toEqual(['the paper `veil` is not an opaque colour token']);
  });
});

describe("Jarvis's contrast rows", () => {
  const { rows, findings } = checkContrast(JARVIS_CONTRAST_ROWS, JARVIS_COLOURS, PAPER, JARVIS_OWN_COLOURS);

  it('all pass, and every one of Jarvis\'s own colours has a row', () => {
    expect(findings).toEqual([]);
    expect(rows).toHaveLength(JARVIS_CONTRAST_ROWS.length);
  });

  it('hold every node kind at 3:1 or more on the panel the galaxy is drawn on', () => {
    for (const kind of ['tier', 'cluster', 'need', 'tool', 'note']) {
      const onPanel = rows.find((r) => r.colour === `kind-${kind}` && r.surface === 'plate-top' && r.opacity === 1);
      expect(onPanel?.ratio, kind).toBeGreaterThanOrEqual(3);
    }
  });
});
