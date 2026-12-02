import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { runCli } from '@/engine/cli';
import { readTree, removeTempDirs } from './fixture-roadmap';
import { FIXTURE_COMMIT, makeRepo, readNote, row, writeNote, writeSnapshot } from './fixture-vault';

afterEach(removeTempDirs);

function generate(env: Record<string, string>, ...args: string[]) {
  return runCli(['generate', ...args], env);
}

const ALPHA_NOTE = `---
type: tool
id: alpha
name: Alpha
aliases:
  - Alpha
kind: Library
tier: T0
cluster: 0A
needs:
  - N01
used_by:
  - A
  - D
decision_class: Core v1
status: catalogued
---

<!-- generated:start -->

# Alpha

Does alpha things

Repository: [acme/alpha](https://github.com/acme/alpha)

<!-- generated:end -->
`;

const ALPHA = row({ Needs: 'N01', 'Used by': 'Architect, Designer', Repository: 'acme/alpha' });
const BETA = row({ ID: 'beta', Tool: 'Beta', Cluster: 'Hosts', 'Cluster ID': '0B', Capability: 'Hosts things' });

describe('generate', () => {
  test('creates one tool note per tool in the snapshot, named by its id, with the status catalogued', () => {
    const { vaultDir, env } = makeRepo({ rows: [ALPHA, BETA] });

    const result = generate(env);

    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
    expect(Object.keys(readTree(vaultDir)).sort()).toEqual(['tools/alpha.md', 'tools/beta.md']);
    expect(readNote(vaultDir, 'tools/alpha.md')).toBe(ALPHA_NOTE);
    expect(result.stdout).toContain(FIXTURE_COMMIT);
    expect(result.stdout).toContain('Created 2 tool notes');
    expect(result.stdout).toContain('tools/alpha.md');
    expect(result.stdout).toContain('tools/beta.md');
  });

  test('writes a tool with no needs and no repository as an empty list and a block without a link', () => {
    const { vaultDir, env } = makeRepo({ rows: [BETA] });

    generate(env);

    expect(readNote(vaultDir, 'tools/beta.md')).toBe(`---
type: tool
id: beta
name: Beta
aliases:
  - Beta
kind: Library
tier: T0
cluster: 0B
needs: []
used_by:
  - A
decision_class: Core v1
status: catalogued
---

<!-- generated:start -->

# Beta

Hosts things

<!-- generated:end -->
`);
  });
});
