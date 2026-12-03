// The one place the G kit's palette slots are mapped to Obelisk tokens: the
// CSS Jarvis puts on the page, read as a stylesheet.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { GLADOS_UI, OBELISK_ACCENT, OBELISK_MODE, OBELISK_PALETTE, OBELISK_SCOPE, obeliskPaletteCss } from '@/design/obelisk-palette';

const KIT_CSS = fs.readFileSync(path.resolve(__dirname, '..', 'app', 'g-kit.css'), 'utf8');

/** The declarations of the one rule in `css`, by property. */
function declarations(css: string): Map<string, string> {
  const body = /\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const out = new Map<string, string>();
  for (const part of body.split(';')) {
    const at = part.indexOf(':');
    if (at > 0) out.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return out;
}

/**
 * The colour, shape and type slots the copied kit gives a value of its own
 * under data-ui="glados" (a value that is not built from another slot).
 */
function kitOwnSlots(): string[] {
  const slots = new Set<string>();
  for (const rule of KIT_CSS.matchAll(/:root\[data-ui='glados'\][^{]*\{([^}]*)\}/g)) {
    for (const m of (rule[1] ?? '').matchAll(/(--g-[a-z0-9-]+):\s*([^;]+);/g)) {
      const [, name = '', value = ''] = m;
      if (/var\(|color-mix/.test(value)) continue;
      if (/^--g-(space|dur|fw)-/.test(name)) continue; // space, motion and weight are not palette or type sizes
      slots.add(name);
    }
  }
  return [...slots].sort();
}

describe('the Obelisk palette', () => {
  const css = obeliskPaletteCss();
  const set = declarations(css);

  test('applies under data-ui="glados" with the Obelisk accent in dark mode, which outranks every palette the kit ships', () => {
    expect([GLADOS_UI, OBELISK_ACCENT, OBELISK_MODE]).toEqual(['glados', 'obelisk', 'dark']);
    expect(OBELISK_SCOPE).toBe(":root[data-ui='glados'][data-accent='obelisk'][data-mode='dark']");
    expect(css.startsWith(`${OBELISK_SCOPE} {`)).toBe(true);
  });

  test('sets only slots the kit declares or reads, so a misspelt slot is caught', () => {
    const known = new Set([...KIT_CSS.matchAll(/(?:var\(|^\s*)(--[a-z0-9-]+)/gm)].map((m) => m[1]));
    expect(known.size).toBeGreaterThan(100);
    expect(Object.keys(OBELISK_PALETTE).filter((slot) => !known.has(slot))).toEqual([]);
  });

  test('sets every slot the kit gives a value of its own', () => {
    const missing = kitOwnSlots().filter((slot) => !set.has(slot));
    expect(missing).toEqual([]);
  });

  test('takes the ground, the panels, the ink and the accent from the Obelisk tokens in DESIGN.md', () => {
    expect(set.get('--g-bg')).toBe('#0D0D0E'); // stage
    expect(set.get('--g-card')).toBe('#1A1B20'); // plate-top
    expect(set.get('--g-ink')).toBe('#E6E2DA'); // ink
    expect(set.get('--g-muted')).toBe('#9C9890'); // muted
    expect(set.get('--g-line')).toBe('#26262A'); // rule
    expect(set.get('--g-accent')).toBe('#4DF0B4'); // Signal Mint
    expect(set.get('--g-accent-rgb')).toBe('77, 240, 180');
  });

  test('draws keyboard focus in Signal Mint, as DESIGN.md says', () => {
    expect(set.get('--g-ring')).toBe('#4DF0B4');
  });

  test('keeps square corners and flat panels', () => {
    for (const slot of ['--g-r-card', '--g-r-well', '--g-r-input', '--g-r-pill']) expect(set.get(slot)).toBe('0px');
    expect(set.get('--g-shadow')).toBe('none');
    expect(set.get('--g-shadow-sm')).toBe('none');
  });

  test('sets the body and label sizes from the Obelisk type, in rem so text scales with the reader\'s font size', () => {
    expect(set.get('--g-fs-body')).toBe('0.8125rem'); // 13px
    expect(set.get('--g-fs-cap')).toBe('0.6875rem'); // 11px
    expect(set.get('--g-fs-display')).toBe('2rem'); // 32px
  });
});

describe('the Tailwind config', () => {
  test('reads no CSS variable that nothing sets, unless it has a fallback', () => {
    const config = fs.readFileSync(path.resolve(__dirname, '..', 'tailwind.config.ts'), 'utf8');
    const css = ['g-kit.css', 'g-kit-base.css', 'jarvis.css'].map((f) => fs.readFileSync(path.resolve(__dirname, '..', 'app', f), 'utf8')).join('\n');
    const set = new Set([
      ...[...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]),
      ...Object.keys(OBELISK_PALETTE),
      '--font-sans', // next/font, in app/layout.tsx
      '--font-mono',
    ]);
    const unset = [...config.matchAll(/var\((--[a-z0-9-]+)\s*(,)?/g)].filter((m) => m[2] === undefined && !set.has(m[1] ?? '')).map((m) => m[1]);
    expect(unset).toEqual([]);
  });
});
