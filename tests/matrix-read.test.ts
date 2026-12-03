// The matrix as the read module gives it. The refusals are the ones the roadmap
// repo's graph generator makes (tool-discovery/test_generate_graph.py, BadInputs).
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readMatrix } from '@/engine/read';
import { removeTempDirs, makeTempDir } from './fixture-roadmap';
import { CLUSTERS, COLUMNS, FIXTURE_COMMIT, type FixtureMatrix, NEEDS, csv, row, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

function read(matrix: FixtureMatrix) {
  const snapshotDir = path.join(makeTempDir('repo'), 'matrix-snapshot');
  writeSnapshot(snapshotDir, matrix);
  return readMatrix(snapshotDir);
}

function problems(matrix: FixtureMatrix): string[] {
  const result = read(matrix);
  if (result.ok) throw new Error('the matrix was accepted');
  expect(result.roadmapCommit).toBe(FIXTURE_COMMIT);
  return result.problems;
}

describe('reading the matrix', () => {
  test('gives each tool with plain ids for its tier, cluster, needs and roles', () => {
    const result = read({
      rows: [
        row({ Needs: 'N01', 'Used by': 'Designer, Analyst', Repository: 'acme/alpha', 'Best fit': 'Yes' }),
        row({ ID: 'beta', Tool: 'Beta, the second', Cluster: 'Hosts', 'Cluster ID': '0B', 'Used by': 'Trader' }),
      ],
      overlaps: { pair: ['alpha', 'beta'] },
    });

    expect(result).toEqual({
      ok: true,
      matrix: {
        roadmapCommit: FIXTURE_COMMIT,
        tools: [
          {
            id: 'alpha', name: 'Alpha', tier: 'T0', cluster: '0A', kind: 'Library',
            capability: 'Does alpha things', decisionClass: 'Core v1', needs: ['N01'], usedBy: ['D', 'M'],
            repository: 'acme/alpha', bestFit: true, implementsClusters: [],
          },
          {
            id: 'beta', name: 'Beta, the second', tier: 'T0', cluster: '0B', kind: 'Library',
            capability: 'Does alpha things', decisionClass: 'Core v1', needs: [], usedBy: ['T'],
            repository: null, bestFit: false, implementsClusters: [],
          },
        ],
        tiers: [
          { id: 'T1', name: 'Upper', description: 'The upper tier.' },
          { id: 'T0', name: 'Lower', description: 'The lower tier.' },
        ],
        clusters: [
          { id: '0A', name: 'Models', tier: 'T0', stream: 'OS', usedBy: ['A', 'D'] },
          { id: '0B', name: 'Hosts', tier: 'T0', stream: 'OS', usedBy: ['A'] },
          { id: '1A', name: 'Skills', tier: 'T1', stream: 'Build', usedBy: ['M'] },
        ],
        needs: [{ id: 'N01', name: 'Review', homeCluster: '1A', phases: ['P1', 'P2'] }],
        overlaps: { pair: ['alpha', 'beta'] },
      },
    });
  });

  test('reports every untranslatable cell with its row', () => {
    const found = problems({
      rows: [
        row(),
        row({ ID: 'b', 'Used by': 'Janitor' }),
        row({ ID: 'c', 'Operated by': 'Nobody' }),
        row({ ID: 'd', 'Cluster ID': '9Z' }),
        row({ ID: 'e', Cluster: 'Wrong name' }),
        row({ ID: 'f', 'Best fit': 'yes' }),
        row({ ID: 'g', 'Value stream': 'Leisure' }),
        row({ ID: 'alpha' }),
      ],
    });

    expect(found).toHaveLength(7);
    const expected: [number, string][] = [
      [3, 'Janitor'], [4, 'Nobody'], [5, '9Z'], [6, 'Wrong name'], [7, 'Best fit'], [8, 'Leisure'], [9, 'earlier row'],
    ];
    expected.forEach(([number, word], index) => {
      expect(found[index]).toContain(`CSV row ${number} `);
      expect(found[index]).toContain(word);
    });
  });

  test('reports every problem in its exact words: row by row, each row in column order, then needs, overlaps and tiers', () => {
    const clusters = { ...CLUSTERS, clusters: [...CLUSTERS.clusters, { ...CLUSTERS.clusters[0], id: '9A', tier: 'T9' }] };
    const found = problems({
      rows: [
        row({
          ID: 'Bad ID', 'Cluster ID': '9Z', 'Best fit': 'yes', 'Value stream': 'Leisure', Needs: 'N01, N01',
          'Implements cluster': '1A, 1A', Stars: 'many', 'Operated by': 'Nobody', 'Used by': 'Janitor',
        }),
        row(),
        row({ Cluster: 'Wrong name' }),
      ],
      clusters,
      needs: [{ ...NEEDS[0], phase: 'soon' }],
      overlaps: { pair: ['alpha', 'ghost', 'alpha'] },
    });

    expect(found).toEqual([
      "CSV row 2 ('Bad ID'): ID is 'Bad ID'; it must be lower-case letters, digits, '.', '_' or '-'.",
      "CSV row 2 ('Bad ID'): Cluster ID '9Z' is not in the clusters file.",
      "CSV row 2 ('Bad ID'): Best fit is 'yes'; it must be 'Yes' or empty.",
      "CSV row 2 ('Bad ID'): Value stream 'Leisure' is not a value stream.",
      "CSV row 2 ('Bad ID'): Needs lists 'N01' more than once.",
      "CSV row 2 ('Bad ID'): Implements cluster lists '1A' more than once.",
      "CSV row 2 ('Bad ID'): Stars is 'many'; it must be a whole number or empty.",
      "CSV row 2 ('Bad ID'): Operated by names 'Nobody', which is not a role.",
      "CSV row 2 ('Bad ID'): Used by names 'Janitor', which is not a role.",
      "CSV row 4 ('alpha'): ID 'alpha' is used by an earlier row.",
      "CSV row 4 ('alpha'): Cluster is 'Wrong name', but the clusters file names 0A 'Models'.",
      "Need N01: phase 'soon' is not a list of phases P0 to P4.",
      "Overlap group 'pair': 'ghost' is not a tool ID in the CSV.",
      "Overlap group 'pair': 'alpha' is listed more than once.",
      "Cluster 9A: tier 'T9' is not in the clusters file.",
    ]);
  });

  test('a row with the wrong number of cells is named by its tool when it has no ID', () => {
    const found = problems({ raw: { toolMatrix: `${csv([row()])}short,row\n` } });

    expect(found).toEqual(["CSV row 3 ('short'): the row does not have 25 cells, one per column."]);
  });

  test('an overlap member must be a tool, named once', () => {
    expect(problems({ overlaps: { pair: ['alpha', 'ghost'] } })[0]).toContain('ghost');
    expect(problems({ overlaps: { pair: ['alpha', 'alpha'] } })[0]).toContain('more than once');
  });

  test.each(['', 'P5', 'P2-P1', 'P2-P2', 'soon', 'P1,, x'])('a need phase must parse: %j', (phase) => {
    expect(problems({ needs: [{ ...NEEDS[0], phase }] })[0]).toContain('N01');
  });

  test('a row with too few or too many cells is reported', () => {
    const good = csv([row()]);
    const found = problems({ raw: { toolMatrix: `${good}short,row\n${good.split('\n')[1]},extra\n` } });

    expect(found).toHaveLength(2);
    expect(found[0]).toContain('CSV row 3 ');
    expect(found[1]).toContain('CSV row 4 ');
  });

  test.each(['Alpha', 'has space', '-lead', '', 'ünï'])('an id is a lower-case slug: %j', (id) => {
    expect(problems({ rows: [row({ ID: id })] })[0]).toContain('ID');
  });

  test('stars are plain digits', () => {
    expect(problems({ rows: [row({ Stars: '²' })] })[0]).toContain('Stars');
    expect(read({ rows: [row({ Stars: '120' })] }).ok).toBe(true);
  });

  test('a need or cluster listed twice in one cell is reported', () => {
    expect(problems({ rows: [row({ Needs: 'N01, N01' })] })[0]).toContain('N01');
    expect(problems({ rows: [row({ 'Implements cluster': '1A, 1A' })] })[0]).toContain('1A');
  });

  test('a cluster must sit in a known tier', () => {
    const clusters = { ...CLUSTERS, clusters: [...CLUSTERS.clusters, { ...CLUSTERS.clusters[0], id: '9A', tier: 'T9' }] };

    expect(problems({ clusters })[0]).toContain('T9');
  });

  test('a CSV without one of the columns is reported by the column', () => {
    const found = problems({ raw: { toolMatrix: csv([row()], COLUMNS.filter((column) => column !== 'Kind')) } });

    expect(found).toEqual(['tool-matrix.csv: missing column(s): Kind.']);
  });

  test.each([
    ['clusters', 'not json', 'clusters.json'],
    ['clusters', '{"tiers":[]}', 'clusters.json: clusters'],
    ['clusters', JSON.stringify({ ...CLUSTERS, clusters: [{ id: '0A', label: 'Models' }] }), 'clusters.json: clusters.0.tier'],
    ['needs', '[]', 'needs.json'],
    ['needs', '{"needs":[{"id":"N01"}]}', 'needs.json: needs.0.phase'],
    ['overlaps', '{}', 'overlaps.json: groups'],
  ] as const)('a broken %s file is reported with its name: %s', (key, content, expected) => {
    expect(problems({ raw: { [key]: content } })[0]).toContain(expected);
  });

  test('a byte order mark at the start of the CSV is not part of the first column', () => {
    expect(read({ raw: { toolMatrix: `﻿${csv([row()])}` } }).ok).toBe(true);
  });

  test('reads quoted cells with commas, doubled quotes and line breaks, and skips an empty line', () => {
    const text = csv([row({ Tool: 'Say "hi", twice', Capability: 'Two\nlines' })]).replace('\n', '\r\n\r\n');
    const result = read({ raw: { toolMatrix: text } });

    expect(result.ok && result.matrix.tools.map((tool) => [tool.name, tool.capability])).toEqual([
      ['Say "hi", twice', 'Two\nlines'],
    ]);
  });
});
