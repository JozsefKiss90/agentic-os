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

/**
 * The module specifiers in `text`: static imports and re-exports, side-effect
 * imports, dynamic import() and require(). Type-only imports and re-exports
 * are left out, since they load nothing.
 */
export function specifiers(text: string): string[] {
  const out: string[] = [];
  const patterns = [
    /^\s*(?:import|export)\s+(type\s+)?[^'";]*?\bfrom\s+['"]([^'"]+)['"]/gm,
    /^\s*import\s+()['"]([^'"]+)['"]/gm,
    /\bimport\(\s*()['"]([^'"]+)['"]\s*\)/g,
    /\brequire\(\s*()['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      if (m[1]) continue;
      out.push(m[2] ?? '');
    }
  }
  return out;
}

function imports(file: string): string[] {
  return specifiers(fs.readFileSync(path.join(ROOT, file), 'utf8'));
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

/** three.js: the `three` package and its modules, and the @react-three packages. */
function isThree(name: string): boolean {
  return /^three(\/|$)|^@react-three\//.test(name);
}

/** Jarvis's page files: everything under app/ except the read-only routes in app/api/. */
const PAGE_FILES = filesUnder('app', (file) => /\.(ts|tsx)$/.test(file) && !file.startsWith(path.join('app', 'api') + path.sep));

/** The repo file a specifier names, if it names one: `@/` paths and relative paths, with or without extension. */
function resolveInRepo(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = specifier.slice(2);
  else if (specifier.startsWith('.')) base = path.join(path.dirname(from), specifier);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    const full = path.join(ROOT, candidate);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return path.normalize(candidate);
  }
  return null;
}

/** Every package the page loads, through every repo module it reaches. */
function packagesReached(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(ts|tsx)$/.test(file)) continue;
    for (const specifier of imports(file)) {
      const inRepo = resolveInRepo(file, specifier);
      if (inRepo !== null) queue.push(inRepo);
      else if (!specifier.startsWith('.') && !specifier.startsWith('@/')) packages.add(specifier);
    }
  }
  return packages;
}

describe('Jarvis imports', () => {
  test('the rule sees the page, and not the routes', () => {
    expect(PAGE_FILES).toContain(path.join('app', 'page.tsx'));
    expect(PAGE_FILES).toContain(path.join('app', 'layout.tsx'));
    expect(PAGE_FILES.filter((file) => file.startsWith(path.join('app', 'api')))).toEqual([]);
  });

  test('reads every way a module is loaded, and skips type-only imports', () => {
    const text = [
      "import a from 'a';",
      "import { b } from 'b';",
      "import type { C } from 'c';",
      "import './d.css';",
      "export { e } from 'e';",
      "export * from 'f';",
      "export type { G } from 'g';",
      "const h = await import('h');",
      "const i = require('i');",
    ].join('\n');
    expect(specifiers(text).sort()).toEqual(['./d.css', 'a', 'b', 'e', 'f', 'h', 'i']);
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

  test('the page does not load the YAML parser: the token check stays out of its module graph', () => {
    const reached = packagesReached([path.join('app', 'page.tsx'), path.join('app', 'layout.tsx')]);
    expect(reached.has('react')).toBe(true); // the walk reaches the kit
    expect(reached.has('lucide-react')).toBe(true);
    expect(reached.has('yaml')).toBe(false);
  });

  test('there is no three.js: not a dependency, and not imported', () => {
    expect(['three', 'three/examples/jsm/controls/OrbitControls.js', '@react-three/fiber'].every(isThree)).toBe(true);
    expect(['threejs-skills', 'react', '@siteimprove/alfa-rules'].some(isThree)).toBe(false);
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter(isThree)).toEqual([]);
    const code = ['app', 'components', 'lib', 'design'].flatMap((dir) => filesUnder(dir, (f) => /\.(ts|tsx)$/.test(f)));
    expect(code.filter((file) => imports(file).some(isThree))).toEqual([]);
  });
});
