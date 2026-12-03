// The top strip's and the tier cards' numbers, derived from the summary and
// graph routes' answers (components/g/jarvis/strip-numbers.ts).
import { describe, expect, test } from 'vitest';
import { stripNumbers, tierCards } from '@/components/g/jarvis/strip-numbers';
import type { KnowledgeGraph } from '@/engine/schema/graph';
import type { VaultSummary } from '@/engine/routes/summary';

const counts = (catalogued: number, implemented: number, retired: number) => ({ catalogued, implemented, retired });

const SUMMARY: VaultSummary = {
  matrixCommit: 'abc1234def5678',
  counts: counts(3, 1, 1),
  tiers: [
    { id: 'T0', name: 'Models', counts: counts(2, 0, 1) },
    { id: 'T1', name: 'Agents', counts: counts(1, 1, 0) },
  ],
  clusters: [],
  uncounted: [],
  lint: { grade: 'finding', errors: 0, findings: 2, toDo: 4 },
};

const base = { summary: '', note: null, degree: 0, authority: 0, betweenness: 0, articulation: false };
const tool = (id: string, tier: string, status: 'catalogued' | 'implemented' | 'retired') => ({
  ...base, id, label: id, kind: 'tool' as const, tier, cluster: `${tier}A`, status, presence: null, best_fit: false, decision_class: 'Core', roles: [], days: null,
});
const need = (id: string) => ({ ...base, id, label: id, kind: 'need' as const, tier: 'T0', cluster: 'T0A', phase: [] });

const GRAPH: KnowledgeGraph = {
  matrixCommit: 'abc1234def5678',
  nodes: [
    { ...base, id: 'T0', label: 'Models', kind: 'tier' },
    { ...base, id: 'T1', label: 'Agents', kind: 'tier' },
    tool('alpha', 'T0', 'catalogued'),
    tool('gamma', 'T1', 'implemented'),
    need('N01'),
    need('N02'),
    need('N03'),
  ],
  edges: [
    { kind: 'serves', from: 'gamma', to: 'N02', evidence: 'Needs', best_fit: true },
    { kind: 'serves', from: 'alpha', to: 'N01', evidence: 'Needs', best_fit: true },
  ],
  clusterRelations: [],
  tierRelations: [],
  unlinked: 5,
  similar: [],
  // The route's own finding, which the strip counts: N01 and N03, served by no implemented tool.
  stackFindings: [
    {
      rule: 'uncovered-need',
      severity: 'high',
      targets: [
        { ids: ['N01'], evidence: 'no implemented tool serves it' },
        { ids: ['N03'], evidence: 'no implemented tool serves it' },
      ],
      fixedBy: ['promote', 'matrix'],
      fix: 'Promote a tool that serves it.',
    },
  ],
};

describe('the top strip', () => {
  test('shows the vault counts, the lint grade, uncovered needs, unlinked tools and the matrix commit', () => {
    expect(stripNumbers(SUMMARY, GRAPH)).toEqual({
      counts: counts(3, 1, 1),
      lint: { grade: 'finding', errors: 0, findings: 2, toDo: 4 },
      // The targets of the route's uncovered-need finding.
      uncoveredNeeds: 2,
      unlinked: 5,
      matrixCommit: 'abc1234def5678',
      inAttention: 'not checked',
    });
  });

  test('counts uncovered needs from the route\'s finding, not from the edges, so the strip and the findings cannot disagree', () => {
    // The edges alone would leave N01 and N03 uncovered; the route's finding names only N03.
    const finding = GRAPH.stackFindings[0]!;
    const one = { ...GRAPH, stackFindings: [{ ...finding, targets: finding.targets.slice(1) }] };
    expect(stripNumbers(SUMMARY, one).uncoveredNeeds).toBe(1);
  });

  test('counts no uncovered need when the route reports no uncovered-need finding', () => {
    expect(stripNumbers(SUMMARY, { ...GRAPH, stackFindings: [] }).uncoveredNeeds).toBe(0);
  });

  test('says nothing it has not read: before either route answers, every number is unknown and attention is not checked', () => {
    expect(stripNumbers(null, null)).toEqual({ counts: null, lint: null, uncoveredNeeds: null, unlinked: null, matrixCommit: null, inAttention: 'not checked' });
  });

  test('takes the matrix commit from the graph while the summary has not answered', () => {
    expect(stripNumbers(null, GRAPH).matrixCommit).toBe('abc1234def5678');
    expect(stripNumbers(null, GRAPH).counts).toBeNull();
  });
});

describe('the tier cards', () => {
  test('are T0 to T7 in order, each with its tier\'s counts from the summary, and none in attention', () => {
    const cards = tierCards(SUMMARY, GRAPH);
    expect(cards.map((c) => c.id)).toEqual(['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
    expect(cards[0]).toEqual({ id: 'T0', name: 'Models', counts: counts(2, 0, 1), focusable: true, attention: false });
    expect(cards[1]).toEqual({ id: 'T1', name: 'Agents', counts: counts(1, 1, 0), focusable: true, attention: false });
  });

  test('a tier the snapshot lacks shows zero counts once the summary has answered, and cannot be focused', () => {
    expect(tierCards(SUMMARY, GRAPH)[5]).toEqual({ id: 'T5', name: null, counts: counts(0, 0, 0), focusable: false, attention: false });
  });

  test('before the routes answer, a card has no counts and cannot be focused', () => {
    expect(tierCards(null, null)[0]).toEqual({ id: 'T0', name: null, counts: null, focusable: false, attention: false });
  });

  test('a card takes its name from the graph while the summary has not answered', () => {
    expect(tierCards(null, GRAPH)[1]).toEqual({ id: 'T1', name: 'Agents', counts: null, focusable: true, attention: false });
  });

  test('carries an attention mark once live readings say an implemented tool in the tier fails its health check', () => {
    const live = new Map([['gamma', { health: 'fail' as const, active: false }]]);
    expect(tierCards(SUMMARY, GRAPH, live).map((c) => c.attention)).toEqual([false, true, false, false, false, false, false, false]);
  });
});
