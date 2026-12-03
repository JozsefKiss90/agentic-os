// The checks that keep the repo sound run where they must: the pre-commit hook
// and CI type-check both projects (tsconfig.json and tsconfig.strict.json), and
// CI runs the browser checks, so accessibility is checked by the build.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const read = (file: string): string => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('npm run typecheck checks both projects', () => {
  const scripts = JSON.parse(read('package.json')).scripts;
  expect(scripts.typecheck).toBe('tsc --noEmit && tsc --noEmit -p tsconfig.strict.json');
});

test('the pre-commit hook type-checks before it lints', () => {
  const hook = read('.githooks/pre-commit');
  const typecheck = hook.indexOf('npm run --silent typecheck');
  expect(typecheck).toBeGreaterThan(-1);
  expect(typecheck).toBeLessThan(hook.indexOf('npm run --silent lint'));
});

test('CI type-checks, and runs the browser checks with Chromium installed', () => {
  const ci = read('.github/workflows/ci.yml');
  expect(ci).toContain('run: npm run typecheck');
  expect(ci).toContain('run: npx playwright install --with-deps chromium');
  expect(ci).toContain('run: npm run test:browser');
});
