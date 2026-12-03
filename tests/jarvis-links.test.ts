// The two links out of Jarvis (the Jarvis spec, "Moving from a star"): the
// note in Obsidian, and the framework map focused on the same thing with the
// fragment the map already reads. Pure data, so checked here as well as
// through the page.
import { describe, expect, test } from 'vitest';
import { frameworkMapHref, obsidianHref } from '@/components/g/jarvis/links';

const MAP = 'https://example.org/roadmap/framework-map.html';

describe('Open in Obsidian', () => {
  test('opens the vault path in the named vault', () => {
    expect(obsidianHref('vault', 'tools/alpha.md')).toBe('obsidian://open?vault=vault&file=tools%2Falpha.md');
  });

  test('encodes a vault name and a path with spaces and reserved characters', () => {
    expect(obsidianHref('My Vault', 'notes/Q&A #1.md')).toBe('obsidian://open?vault=My%20Vault&file=notes%2FQ%26A%20%231.md');
  });
});

describe('Show in framework map', () => {
  test('a tier opens the map at the tier', () => {
    expect(frameworkMapHref(MAP, { kind: 'tier', id: 'T6' })).toBe(`${MAP}#tier=T6`);
  });

  test('a cluster opens the map at the cluster', () => {
    expect(frameworkMapHref(MAP, { kind: 'cluster', id: '1A' })).toBe(`${MAP}#cluster=1A`);
  });

  test('a tool opens its cluster with the tool selected', () => {
    expect(frameworkMapHref(MAP, { kind: 'tool', id: 'serena', cluster: '4A' })).toBe(`${MAP}#cluster=4A&select=tool:serena`);
  });

  test('a need is selected and traced', () => {
    expect(frameworkMapHref(MAP, { kind: 'need', id: 'N01' })).toBe(`${MAP}#select=N01&lens=need&need=N01`);
  });

  test('a free note has no map link', () => {
    expect(frameworkMapHref(MAP, { kind: 'note', id: 'Reading' })).toBeNull();
  });

  test('encodes each id, keeping the map\'s `tool:` prefix as written', () => {
    expect(frameworkMapHref(MAP, { kind: 'tool', id: 'a&b', cluster: '4 A' })).toBe(`${MAP}#cluster=4%20A&select=tool:a%26b`);
    expect(frameworkMapHref(MAP, { kind: 'need', id: 'N#1' })).toBe(`${MAP}#select=N%231&lens=need&need=N%231`);
  });

  test('a fragment already on the address is replaced, not appended to', () => {
    expect(frameworkMapHref(`${MAP}#stack=on`, { kind: 'tier', id: 'T0' })).toBe(`${MAP}#tier=T0`);
  });
});
