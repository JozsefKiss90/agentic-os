// Jarvis is built from the G kit alone (ADR 0005 in the roadmap repo): no page
// file imports a component from outside the kit, and there is no three.js.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

function filesUnder(dir: string, keep: (file: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(relative, keep));
    else if (keep(relative)) out.push(relative);
  }
  return out;
}

/** The module specifiers a file imports, type-only imports left out. */
function imports(file: string): string[] {
  const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out: string[] = [];
  for (const m of text.matchAll(/^\s*(import|export)\s+(type\s+)?[^'";]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)) {
    if (m[2] !== undefined) continue;
    out.push(m[3] ?? m[4] ?? '');
  }
  return out;
}

/** What a Jarvis page file may import: the kit, the Obelisk design code, and the framework. */
function allowed(specifier: string): boolean {
  return (
    /^@\/components\/g(\/|$)/.test(specifier) ||
    /^@\/design\//.test(specifier) ||
    /^\.\/[^/]+\.css$/.test(specifier) ||
    ['react', 'next', 'next/font/local'].includes(specifier)
  );
}

/** Jarvis's page files: everything under app/ except the read-only routes. */
const PAGE_FILES = filesUnder('app', (file) => /\.(ts|tsx)$/.test(file) && !file.startsWith(path.join('app', 'api')));

describe('Jarvis imports', () => {
  test('the rule sees the page', () => {
    expect(PAGE_FILES).toContain(path.join('app', 'page.tsx'));
    expect(PAGE_FILES).toContain(path.join('app', 'layout.tsx'));
  });

  test('no page file imports a component from outside the G kit', () => {
    const outside = PAGE_FILES.flatMap((file) => imports(file).filter((s) => !allowed(s)).map((s) => `${file}: ${s}`));
    expect(outside).toEqual([]);
  });

  test('the rule refuses another kit, an icon set and a FounderOS part outside the kit', () => {
    for (const specifier of ['@radix-ui/react-tabs', 'lucide-react', '@/components/knowledge/KnowledgeG', '../components/Sidebar']) {
      expect(allowed(specifier), specifier).toBe(false);
    }
  });

  test('there is no three.js: not a dependency, and not imported', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((name) => /^(three|@react-three\/)|three/.test(name))).toEqual([]);
    const code = ['app', 'components', 'lib', 'design'].flatMap((dir) => filesUnder(dir, (f) => /\.(ts|tsx)$/.test(f)));
    expect(code.filter((file) => imports(file).some((s) => /^(three|@react-three\/)/.test(s)))).toEqual([]);
  });
});
