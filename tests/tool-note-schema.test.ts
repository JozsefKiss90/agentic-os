import { describe, expect, test } from 'vitest';
import { TOOL_NOTE_GENERATOR_KEYS, TOOL_NOTE_PARTNER_KEYS, toolNoteSchema } from '@/engine/schema/tool-note';

const CATALOGUED = {
  type: 'tool',
  id: 'alpha',
  name: 'Alpha',
  aliases: ['Alpha'],
  kind: 'Library',
  tier: 'T0',
  cluster: '0A',
  needs: [],
  used_by: ['A'],
  decision_class: 'Core v1',
  status: 'catalogued',
};

const IMPLEMENTED = {
  ...CATALOGUED,
  status: 'implemented',
  evidence: 'path:tools/alpha',
  invoke: ['alpha', '--version'],
  usable_by: 'jk',
  usable_on: '2026-12-02',
  presence: 'standing',
  probe: 'port:8080',
  moved_by: 'jk',
  moved_on: '2026-12-02',
  moved_from: 'catalogued',
};

describe('the tool note schema', () => {
  test('declares the generator-owned keys and the partner-owned keys in the order of the spec', () => {
    expect(TOOL_NOTE_GENERATOR_KEYS).toEqual([
      'type', 'id', 'name', 'aliases', 'kind', 'tier', 'cluster', 'needs', 'used_by', 'decision_class',
    ]);
    expect(TOOL_NOTE_PARTNER_KEYS).toEqual([
      'status', 'evidence', 'invoke', 'usable_by', 'usable_on', 'presence', 'probe', 'active_declared',
      'moved_by', 'moved_on', 'moved_from', 'retired_reason', 'replaced_by',
    ]);
  });

  test('accepts a catalogued note with the status as its only partner key', () => {
    expect(toolNoteSchema.safeParse(CATALOGUED).success).toBe(true);
  });

  test('accepts the partner keys of an implemented and of a retired tool', () => {
    expect(toolNoteSchema.safeParse(IMPLEMENTED).success).toBe(true);
    const retired = {
      ...CATALOGUED,
      status: 'retired',
      active_declared: 'no',
      moved_from: 'implemented',
      retired_reason: 'Replaced.',
      replaced_by: 'beta',
    };
    expect(toolNoteSchema.safeParse(retired).success).toBe(true);
  });

  test('rejects an unknown key and names it', () => {
    const result = toolNoteSchema.safeParse({ ...CATALOGUED, owner: 'jk' });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('owner');
  });

  test('is flat: a nested map is rejected wherever it stands', () => {
    expect(toolNoteSchema.safeParse({ ...CATALOGUED, name: { first: 'Alpha' } }).success).toBe(false);
    expect(toolNoteSchema.safeParse({ ...CATALOGUED, needs: [{ id: 'N01' }] }).success).toBe(false);
    expect(toolNoteSchema.safeParse({ ...IMPLEMENTED, evidence: { path: 'tools/alpha' } }).success).toBe(false);
    expect(toolNoteSchema.safeParse({ ...IMPLEMENTED, invoke: [['alpha']] }).success).toBe(false);
  });

  test.each([
    ['a missing status', { ...CATALOGUED, status: undefined }],
    ['a status outside the three', { ...CATALOGUED, status: 'adopted' }],
    ['a missing generator key', { ...CATALOGUED, cluster: undefined }],
    ['another note type', { ...CATALOGUED, type: 'cluster' }],
    ['evidence without a known prefix', { ...IMPLEMENTED, evidence: 'tools/alpha' }],
    ['a probe without a known prefix', { ...IMPLEMENTED, probe: 'ping:host' }],
    ['a date that is not YYYY-MM-DD', { ...IMPLEMENTED, usable_on: '2 December 2026' }],
    ['a presence that is neither standing nor triggered', { ...IMPLEMENTED, presence: 'always' }],
    ['an invoke that is one string', { ...IMPLEMENTED, invoke: 'alpha --version' }],
  ])('rejects %s', (_name, note) => {
    expect(toolNoteSchema.safeParse(note).success).toBe(false);
  });
});
