// Starts the built app (next start) against a fixture vault: a small matrix
// snapshot and the vault generate writes from it, in a temp folder that is
// removed when the server stops. Playwright's webServer runs this; run
// `next build` first (npm run test:browser does).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { runCli } from '@/engine/cli';
import { removeTempDirs } from '../fixture-roadmap';
import { makeRepo, writeNote } from '../fixture-vault';
import { FIXTURE_NOTES, FIXTURE_SETTINGS } from './fixture-notes';

const port = process.env.JARVIS_TEST_PORT ?? '3124';
const repo = makeRepo();
const generated = runCli(['generate'], { ...process.env, ...repo.env });
if (generated.exitCode !== 0) {
  process.stderr.write(generated.stderr);
  removeTempDirs();
  process.exit(1);
}
for (const [relative, text] of Object.entries(FIXTURE_NOTES)) writeNote(repo.vaultDir, relative, text);

// next itself, not through npx, so the SIGTERM Playwright sends reaches the
// server and the port is freed.
const next = path.resolve(__dirname, '..', '..', 'node_modules', '.bin', 'next');
const server = spawn(next, ['start', '--port', port], {
  env: { ...process.env, ...repo.env, ...FIXTURE_SETTINGS },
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
