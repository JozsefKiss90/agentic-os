// Starts the built app (next start) against one of the browser fixtures
// (tests/browser/fixtures.ts), named by JARVIS_TEST_FIXTURE: `vault` (the
// default) or `day-one`, in a temp folder that is removed when the server
// stops. Playwright's webServer runs this once per fixture; run `next build`
// first (npm run test:browser does).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { removeTempDirs } from '../fixture-roadmap';
import { FIXTURES, buildFixture, type FixtureName } from './fixtures';

const port = process.env.JARVIS_TEST_PORT ?? '3124';
const name = (process.env.JARVIS_TEST_FIXTURE ?? 'vault') as FixtureName;
if (!FIXTURES.includes(name)) {
  process.stderr.write(`JARVIS_TEST_FIXTURE must be one of ${FIXTURES.join(', ')}, not ${name}\n`);
  process.exit(1);
}

let env: Record<string, string>;
try {
  env = buildFixture(name);
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  removeTempDirs();
  process.exit(1);
}

// next itself, not through npx, so the SIGTERM Playwright sends reaches the
// server and the port is freed.
const next = path.resolve(__dirname, '..', '..', 'node_modules', '.bin', 'next');
const server = spawn(next, ['start', '--port', port], {
  env: { ...process.env, ...env },
  stdio: 'inherit',
});

function stop(): void {
  server.kill('SIGTERM');
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
server.on('exit', (code) => {
  removeTempDirs();
  process.exit(code ?? 0);
});
