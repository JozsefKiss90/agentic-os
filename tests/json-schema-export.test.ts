// The note schemas and the tool state file's shape, exported as JSON Schema for
// tools outside TypeScript. The export is committed; these tests fail when it is
// not what the schemas produce, as the roadmap repo's committed-graph test does.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { JSON_SCHEMA_DIR, jsonSchemaFiles } from '@/engine/schema/json-schema';
import { makeTempDir, readTree, removeTempDirs } from './fixture-roadmap';

afterEach(removeTempDirs);

const root = path.resolve(__dirname, '..');
const committed = path.join(root, JSON_SCHEMA_DIR);

const NAMES = [
  'cluster-note.schema.json',
  'free-note.schema.json',
  'knowledge-graph.schema.json',
  'need-note.schema.json',
  'tier-note.schema.json',
  'tool-note.schema.json',
  'tool-state.schema.json',
];

describe('the JSON Schema export', () => {
  test('has one file per note schema, one for the tool state file and one for the knowledge graph', () => {
    expect(jsonSchemaFiles().map((file) => file.path).sort()).toEqual(NAMES);
  });

  test('the committed export is what the schemas produce', () => {
    const files = fs.readdirSync(committed).filter((name) => name.endsWith('.json')).sort();
    expect(files).toEqual(NAMES);
    for (const file of jsonSchemaFiles()) {
      expect(fs.readFileSync(path.join(committed, file.path), 'utf8'), `${JSON_SCHEMA_DIR}/${file.path} is stale: run npm run export-schemas`).toBe(file.content);
    }
  });

  test('the tool note schema rejects an unknown key and names its required keys', () => {
    const tool = JSON.parse(jsonSchemaFiles().find((file) => file.path === 'tool-note.schema.json')?.content ?? '{}');
    expect(tool.additionalProperties).toBe(false);
    expect(tool.required).toEqual(['type', 'id', 'name', 'aliases', 'kind', 'tier', 'cluster', 'needs', 'used_by', 'decision_class', 'status']);
    expect(tool.properties.status.enum).toEqual(['catalogued', 'implemented', 'retired']);
    expect(tool.properties.evidence.pattern).toBe('^(path|config|url):.+');
  });

  test('the tool state schema reads version 1 and entries keyed by id, and lets a later key through', () => {
    const state = JSON.parse(jsonSchemaFiles().find((file) => file.path === 'tool-state.schema.json')?.content ?? '{}');
    expect(state.properties.version.const).toBe(1);
    expect(state.required).toEqual(['version', 'vault_commit', 'matrix_commit', 'tools']);
    expect(state.properties.tools.type).toBe('object');
    expect(state.properties.tools.additionalProperties.required).toEqual(['status', 'moved_on', 'presence']);
    expect(state.additionalProperties).not.toBe(false);
  });

  test('the knowledge graph schema names the five node kinds, the six cross-reference kinds, the similar pairs and the stack findings', () => {
    const graph = JSON.parse(jsonSchemaFiles().find((file) => file.path === 'knowledge-graph.schema.json')?.content ?? '{}');
    expect(graph.required).toEqual(['matrixCommit', 'nodes', 'edges', 'clusterRelations', 'tierRelations', 'unlinked', 'similar', 'stackFindings']);
    const kinds = (items: { properties: { kind: { const: string } } }[]) => items.map((item) => item.properties.kind.const);
    expect(kinds(graph.properties.nodes.items.oneOf)).toEqual(['tier', 'cluster', 'tool', 'need', 'note']);
    for (const node of graph.properties.nodes.items.oneOf) expect(node.required).toEqual(expect.arrayContaining(['authority', 'betweenness', 'articulation']));
    expect(kinds(graph.properties.edges.items.oneOf)).toEqual(['serves', 'overlaps', 'implements', 'home', 'replaces', 'link']);
    expect(graph.properties.similar.items.properties.kind.const).toBe('similar');
    const finding = graph.properties.stackFindings.items;
    expect(finding.required).toEqual(['rule', 'severity', 'targets', 'fixedBy', 'fix']);
    expect(finding.properties.rule.enum).toEqual(['uncovered-need', 'single-tool-need', 'running-duplicates', 'bridge', 'possible-overlap']);
    expect(finding.properties.fixedBy.items.enum).toEqual(['promote', 'retire', 'matrix']);
  });

  test('export-schemas writes the export, and a second run changes no byte', () => {
    const out = makeTempDir('schemas');
    const env = { AGENTIC_OS_JSON_SCHEMA_DIR: out };

    const first = runCli(['export-schemas'], env);
    const written = readTree(out);
    const second = runCli(['export-schemas'], env);

    expect(first.exitCode).toBe(0);
    expect(Object.keys(written).sort()).toEqual(NAMES);
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain('Nothing changed');
    expect(readTree(out)).toEqual(written);
  });
});
