// What Jarvis shows of the stack findings (the Jarvis spec, "Stack findings"):
// each finding as the panel and the section word it, from the graph route's
// answer. The route finds them (engine/graph/findings.ts); this only names
// them, counts their targets and orders them. Stack findings say what the
// stack lacks or doubles up on; they are worded apart from lint's findings,
// which say where the vault disagrees with the matrix.
import { GRAPH_SETTINGS } from '@/engine/graph/settings';
import type { KnowledgeGraph, Severity, StackFinding, StackFindingRule } from '@/engine/schema/graph';

type Fix = StackFinding['fixedBy'][number];

/** What sets stack findings apart from lint's, said in the panel and the section. */
export const STACK_NOT_LINT = 'What the stack lacks or doubles up on, read from the graph. Lint’s findings, where the vault disagrees with the matrix, are counted in the top strip.';

/**
 * A finding's severity as the kit's tag tone (GTagTone in components/g/Controls.tsx),
 * named here as plain strings so this module stays free of the kit's components.
 */
export const SEVERITY_TONE: Readonly<Record<Severity, 'err' | 'warn' | 'neutral'>> = { high: 'err', medium: 'warn', low: 'neutral' };

/** How many findings the upper-right panel shows. */
export const PANEL_FINDINGS = 5;

/** One thing a finding is about, each of its ids named so it can be focused. */
export type TargetView = {
  /** Its ids, joined: unique within a finding. */
  key: string;
  ids: { id: string; label: string }[];
  /** The number or the fact that made it a target. */
  evidence: string;
};

export type FindingView = {
  rule: StackFindingRule;
  severity: Severity;
  /** The rule's name: "Uncovered need". */
  label: string;
  /** What the rule holds, in one sentence. */
  ruleText: string;
  /** How many targets, in the target's own word: "3 needs". */
  countText: string;
  targets: TargetView[];
  /** The fix, in the route's sentence. */
  fix: string;
  /** What fixes it: "Fixed by a promote or the matrix". */
  fixedByText: string;
};

/** The most severe first. Kept here, not read from the schema, so the page does not load zod. */
const SEVERITY_RANK: Readonly<Record<Severity, number>> = { high: 0, medium: 1, low: 2 };

/**
 * Each rule's name, what it holds, and what one of its targets is called, in
 * the order of the spec's table, which breaks a tie.
 */
const RULES: Readonly<Record<StackFindingRule, { label: string; ruleText: string; target: [string, string] }>> = {
  'uncovered-need': { label: 'Uncovered need', ruleText: 'No implemented tool serves it.', target: ['need', 'needs'] },
  'single-tool-need': { label: 'Single-tool need', ruleText: 'Exactly one implemented tool serves it.', target: ['need', 'needs'] },
  'running-duplicates': {
    label: 'Running duplicates',
    ruleText: 'Two or more implemented tools in one overlap group.',
    target: ['overlap group', 'overlap groups'],
  },
  bridge: {
    label: 'Bridge',
    ruleText: `A tool that holds the catalogue together: an articulation point, among the ${GRAPH_SETTINGS.bridges} of highest betweenness.`,
    target: ['tool', 'tools'],
  },
  'possible-overlap': { label: 'Possible overlap', ruleText: 'Two similar tools that share no overlap group.', target: ['pair', 'pairs'] },
};

const RULE_ORDER = Object.keys(RULES) as StackFindingRule[];

const FIX_WORDS: Readonly<Record<Fix, string>> = { promote: 'a promote', retire: 'a retire', matrix: 'the matrix' };

function words(list: string[]): string {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`;
}

/** Severity first, then the most targets, then the spec's table. */
function compare(a: StackFinding, b: StackFinding): number {
  return (
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.targets.length - a.targets.length || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule)
  );
}

/** Every stack finding as the page shows it, in the spec's order. */
export function findingsView(graph: Pick<KnowledgeGraph, 'nodes' | 'stackFindings'>): FindingView[] {
  const labels = new Map(graph.nodes.map((n) => [n.id, n.label]));
  return [...graph.stackFindings].sort(compare).map((finding) => {
    const rule = RULES[finding.rule];
    const n = finding.targets.length;
    return {
      rule: finding.rule,
      severity: finding.severity,
      label: rule.label,
      ruleText: rule.ruleText,
      countText: `${n} ${n === 1 ? rule.target[0] : rule.target[1]}`,
      targets: finding.targets.map((target) => ({
        key: target.ids.join(' '),
        ids: target.ids.map((id) => ({ id, label: labels.get(id) ?? id })),
        evidence: target.evidence,
      })),
      fix: finding.fix,
      fixedByText: `Fixed by ${words(finding.fixedBy.map((f) => FIX_WORDS[f]))}`,
    };
  });
}

/** The findings the upper-right panel shows: the first five. */
export function topFindings(findings: readonly FindingView[]): FindingView[] {
  return findings.slice(0, PANEL_FINDINGS);
}
