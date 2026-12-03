// What Jarvis shows of the stack findings (the Jarvis spec, "Stack findings"):
// the top five in the upper-right panel, and every finding with its targets
// and its fix in the Findings section. Pure data from the graph route's
// answer, so checked here as well as through the page.
import { describe, expect, test } from 'vitest';
import { findingsView, topFindings } from '@/components/g/jarvis/findings-view';
import type { KnowledgeGraph, StackFinding } from '@/engine/schema/graph';

type Graph = Pick<KnowledgeGraph, 'nodes' | 'stackFindings'>;

const node = (id: string, label: string) => ({ id, label }) as KnowledgeGraph['nodes'][number];

const NODES = [node('N01', 'Plan'), node('N02', 'Deploy'), node('N03', 'Review'), node('alpha', 'Alpha'), node('gamma', 'Gamma'), node('beta', 'Beta')];

const finding = (rule: StackFinding['rule'], severity: StackFinding['severity'], targets: StackFinding['targets']): StackFinding => ({
  rule,
  severity,
  targets,
  fixedBy: ['matrix'],
  fix: 'A fix.',
});

describe('the top five', () => {
  test('sorts by severity, then by number of targets, most first, whatever order the route gave', () => {
    const graph: Graph = {
      nodes: NODES,
      stackFindings: [
        finding('bridge', 'low', [{ ids: ['alpha'], evidence: 'betweenness 2' }]),
        finding('single-tool-need', 'medium', [{ ids: ['N02'], evidence: 'served by gamma alone' }]),
        finding('running-duplicates', 'medium', [
          { ids: ['alpha', 'gamma'], evidence: 'overlap group pair' },
          { ids: ['beta', 'gamma'], evidence: 'overlap group two' },
        ]),
        finding('uncovered-need', 'high', [{ ids: ['N01'], evidence: 'served by no implemented tool' }]),
      ],
    };
    expect(topFindings(findingsView(graph)).map((f) => f.rule)).toEqual(['uncovered-need', 'running-duplicates', 'single-tool-need', 'bridge']);
  });

  test('a tie in severity and count keeps the order of the spec’s table', () => {
    const graph: Graph = {
      nodes: NODES,
      stackFindings: [
        finding('possible-overlap', 'low', [{ ids: ['alpha', 'beta'], evidence: 'similarity 0.7' }]),
        finding('bridge', 'low', [{ ids: ['gamma'], evidence: 'betweenness 1' }]),
      ],
    };
    expect(topFindings(findingsView(graph)).map((f) => f.rule)).toEqual(['bridge', 'possible-overlap']);
  });

  test('keeps at most five', () => {
    const many = Array.from({ length: 7 }, () => finding('bridge', 'low', [{ ids: ['alpha'], evidence: 'x' }]));
    expect(topFindings(findingsView({ nodes: NODES, stackFindings: many }))).toHaveLength(5);
  });

  test('each says its severity, its rule and how many targets it has, in the target’s own word', () => {
    const graph: Graph = {
      nodes: NODES,
      stackFindings: [
        finding('uncovered-need', 'high', [
          { ids: ['N01'], evidence: 'served by no implemented tool' },
          { ids: ['N03'], evidence: 'served by no implemented tool' },
        ]),
        finding('running-duplicates', 'medium', [{ ids: ['alpha', 'gamma'], evidence: 'overlap group pair' }]),
        finding('possible-overlap', 'low', [{ ids: ['alpha', 'beta'], evidence: 'similarity 0.7' }]),
        finding('bridge', 'low', [{ ids: ['alpha'], evidence: 'betweenness 2' }]),
      ],
    };
    const shown = findingsView(graph).map((f) => [f.severity, f.label, f.rule, f.ruleText, f.countText]);
    expect(shown).toEqual([
      ['high', 'Uncovered need', 'uncovered-need', 'No implemented tool serves it.', '2 needs'],
      ['medium', 'Running duplicates', 'running-duplicates', 'Two or more implemented tools in one overlap group.', '1 overlap group'],
      ['low', 'Bridge', 'bridge', 'A tool that holds the catalogue together: an articulation point, among the 12 of highest betweenness.', '1 tool'],
      ['low', 'Possible overlap', 'possible-overlap', 'Two similar tools that share no overlap group.', '1 pair'],
    ]);
  });
});

describe('a finding’s targets and fix', () => {
  test('every target is listed, each id named and focusable, with its evidence', () => {
    const graph: Graph = {
      nodes: NODES,
      stackFindings: [
        finding('running-duplicates', 'medium', [
          { ids: ['alpha', 'gamma'], evidence: 'overlap group pair' },
          { ids: ['beta', 'gamma'], evidence: 'overlap group two' },
        ]),
      ],
    };
    const [shown] = findingsView(graph);
    expect(shown?.targets).toEqual([
      { key: 'alpha gamma', evidence: 'overlap group pair', ids: [{ id: 'alpha', label: 'Alpha' }, { id: 'gamma', label: 'Gamma' }] },
      { key: 'beta gamma', evidence: 'overlap group two', ids: [{ id: 'beta', label: 'Beta' }, { id: 'gamma', label: 'Gamma' }] },
    ]);
  });

  test('an id the graph has no node for is still listed, by its id', () => {
    const [shown] = findingsView({ nodes: [], stackFindings: [finding('bridge', 'low', [{ ids: ['ghost'], evidence: 'betweenness 1' }])] });
    expect(shown?.targets[0]?.ids).toEqual([{ id: 'ghost', label: 'ghost' }]);
  });

  test('says how it is fixed: the route’s sentence and what fixes it, never a note to write', () => {
    const graph: Graph = {
      nodes: NODES,
      stackFindings: [
        {
          rule: 'uncovered-need',
          severity: 'high',
          targets: [{ ids: ['N01'], evidence: 'served by no implemented tool' }],
          fixedBy: ['promote', 'matrix'],
          fix: "Promote a tool that serves the need, or name the need in a tool's Needs cell in the matrix.",
        },
        { ...finding('running-duplicates', 'medium', [{ ids: ['alpha', 'gamma'], evidence: 'overlap group pair' }]), fixedBy: ['retire'] },
      ],
    };
    const shown = findingsView(graph);
    expect(shown.map((f) => [f.fix, f.fixedByText])).toEqual([
      ["Promote a tool that serves the need, or name the need in a tool's Needs cell in the matrix.", 'Fixed by a promote or the matrix'],
      ['A fix.', 'Fixed by a retire'],
    ]);
  });
});
