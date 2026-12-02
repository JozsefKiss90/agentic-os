import { describe, expect, test } from 'vitest';
import { freeNoteSchema } from '@/engine/schema/free-note';
import {
  CLUSTER_NOTE_KEYS,
  NEED_NOTE_KEYS,
  TIER_NOTE_KEYS,
  clusterNoteSchema,
  needNoteSchema,
  tierNoteSchema,
} from '@/engine/schema/place-notes';

const CLUSTER = { type: 'cluster', id: '0A', name: 'Models', aliases: ['Models'], tier: 'T0' };
const TIER = { type: 'tier', id: 'T0', name: 'Lower', aliases: ['Lower'] };
const NEED = { type: 'need', id: 'N01', name: 'Review', aliases: ['Review'], home_cluster: '1A', phase: ['P1', 'P2'] };

describe('the cluster, tier and need note schemas', () => {
  test('declare generated keys only, in the order of the spec', () => {
    expect(CLUSTER_NOTE_KEYS).toEqual(['type', 'id', 'name', 'aliases', 'tier']);
    expect(TIER_NOTE_KEYS).toEqual(['type', 'id', 'name', 'aliases']);
    expect(NEED_NOTE_KEYS).toEqual(['type', 'id', 'name', 'aliases', 'home_cluster', 'phase']);
  });

  test('accept the notes the generator writes', () => {
    expect(clusterNoteSchema.safeParse(CLUSTER).success).toBe(true);
    expect(tierNoteSchema.safeParse(TIER).success).toBe(true);
    expect(needNoteSchema.safeParse(NEED).success).toBe(true);
  });

  test.each([
    ['a partner key on a cluster note', clusterNoteSchema, { ...CLUSTER, status: 'catalogued' }],
    ['a cluster note without its tier', clusterNoteSchema, { ...CLUSTER, tier: undefined }],
    ['a tier note of another type', tierNoteSchema, { ...TIER, type: 'cluster' }],
    ['a nested map', tierNoteSchema, { ...TIER, name: { en: 'Lower' } }],
    ['a need note with a phase outside P0 to P4', needNoteSchema, { ...NEED, phase: ['P5'] }],
    ['a need note with the phase as one string', needNoteSchema, { ...NEED, phase: 'P1-P2' }],
  ])('reject %s', (_name, schema, note) => {
    expect(schema.safeParse(note).success).toBe(false);
  });
});

describe('the free note schema', () => {
  test('takes a type and a title, and nothing else', () => {
    expect(freeNoteSchema.safeParse({ type: 'note', title: 'Idea' }).success).toBe(true);
    expect(freeNoteSchema.safeParse({ type: 'note', title: '' }).success).toBe(false);
    expect(freeNoteSchema.safeParse({ type: 'note', title: 'Idea', tags: ['x'] }).success).toBe(false);
    expect(freeNoteSchema.safeParse({ type: 'tool', title: 'Idea' }).success).toBe(false);
  });
});
