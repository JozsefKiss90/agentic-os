// The node kinds' colours and shapes and the status marks, as the direction
// stage for Jarvis chose them (ticket 37): the rules of the Jarvis spec's
// "Drawing status", held on the registry and the tokens.
import { describe, expect, test } from 'vitest';
import { contrast, composite, parseColour } from '@/design/contrast';
import { DECISION_CLASS_TOKENS, KIND_COLOURS, MARK_COLOURS } from '@/design/jarvis-tokens';
import { JARVIS_PROPERTIES, slotColour } from '@/design/obelisk-palette';
import { OBELISK_TOKENS } from '@/design/obelisk-tokens';
import { NODE_KIND_REGISTRY, STATUS_MARK_REGISTRY } from '@/engine/graph/registry';
import { markFill, markPath, shapePath } from '@/components/g/jarvis/kinds';

const colours = OBELISK_TOKENS.tokens.colors;
const kinds = Object.entries(NODE_KIND_REGISTRY);
/** A token value flattened onto the panel, as it is seen. */
const seen = (value: string): readonly [number, number, number] => {
  const c = parseColour(value);
  if (!c) throw new Error(`${value} is not a colour`);
  return composite(c.rgb, c.alpha, parseColour(colours['plate-top'])!.rgb);
};
/** Whether two colours, as seen on the panel, differ by more than 40 in at least one channel: a coarse guard against two that read as one. */
const distinct = (a: string, b: string): boolean => {
  const [x, y] = [seen(a), seen(b)];
  return Math.max(...x.map((v, i) => Math.abs(v - (y[i] ?? 0)))) > 40;
};

describe('the five node kinds', () => {
  test('each takes its own Jarvis colour slot, which the palette puts on the page', () => {
    for (const [kind, entry] of kinds) {
      expect(entry.colourSlot).toBe(`kind-${kind}`);
      expect(slotColour(entry.colourSlot)).toBe(`var(--jv-kind-${kind}, var(--g-ink))`);
      expect(JARVIS_PROPERTIES[`--jv-kind-${kind}`]).toBe(KIND_COLOURS[kind as keyof typeof KIND_COLOURS]);
    }
  });

  test('differ from each other by shape as well as by colour', () => {
    expect(new Set(kinds.map(([, e]) => e.shape)).size).toBe(kinds.length);
    const values = Object.values(KIND_COLOURS);
    for (const a of values) for (const b of values) if (a !== b) expect(distinct(a, b), `${a} and ${b}`).toBe(true);
  });

  test('take none of the four decision-class colours, nor Signal Mint or Tally Yellow', () => {
    const reserved = [...DECISION_CLASS_TOKENS, 'accent', 'count'].map((t) => colours[t as keyof typeof colours]);
    for (const value of [...Object.values(KIND_COLOURS), ...Object.values(MARK_COLOURS)]) {
      for (const taken of reserved) expect(distinct(value, taken), `${value} against ${taken}`).toBe(true);
    }
  });

  test('each holds 3:1 on the panel the galaxy is drawn on', () => {
    const panel = seen(colours['plate-top']);
    for (const value of Object.values(KIND_COLOURS)) expect(contrast(seen(value), panel)).toBeGreaterThanOrEqual(3);
  });

  test('each shape the registry names is drawn as its own outline', () => {
    const outlines = kinds.filter(([kind]) => kind !== 'tier').map(([, e]) => shapePath(e.shape, 4).replace(/[^A-Za-z]/g, ''));
    expect(new Set(outlines).size).toBe(outlines.length);
  });
});

describe('the status marks', () => {
  test('implemented and retired are drawn; attention, active and idle wait for the live readings', () => {
    const drawn = Object.entries(STATUS_MARK_REGISTRY).filter(([, e]) => e.drawn).map(([m]) => m);
    expect(drawn).toEqual(['implemented', 'retired']);
  });

  test('differ by shape, and the two that share a place differ by fill', () => {
    const marks = Object.values(STATUS_MARK_REGISTRY);
    expect(new Set(marks.map((e) => e.shape)).size).toBe(marks.length);
    expect(markFill(STATUS_MARK_REGISTRY.active.shape)).toBe(true);
    expect(markFill(STATUS_MARK_REGISTRY.idle.shape)).toBe(false);
  });

  test('each has a path round a star, and an unknown shape is refused', () => {
    for (const e of Object.values(STATUS_MARK_REGISTRY)) expect(markPath(e.shape, 4)).toMatch(/^M/);
    expect(() => markPath('halo', 4)).toThrow('cannot draw: halo');
  });

  test('take their colour from the Obelisk ink and muted, and attention from its own token', () => {
    expect(STATUS_MARK_REGISTRY.implemented.colourSlot).toBe('ink');
    expect(STATUS_MARK_REGISTRY.retired.colourSlot).toBe('muted');
    expect(slotColour(STATUS_MARK_REGISTRY.attention.colourSlot)).toBe('var(--jv-mark-attention, var(--g-ink))');
    expect(JARVIS_PROPERTIES['--jv-mark-attention']).toBe(MARK_COLOURS.attention);
  });
});
