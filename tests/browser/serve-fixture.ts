// Starts the built app (next start) against a fixture vault: a small matrix
// snapshot and the vault generate writes from it, in a temp folder that is
// removed when the server stops. Playwright's webServer runs this; run
// `next build` first (npm run test:browser does).
import { spawn } from 'node:child_process';
import { runCli } from '@/engine/cli';
import { removeTempDirs } from '../fixture-roadmap';
import { makeRepo } from '../fixture-vault';

const port = process.env.JARVIS_TEST_PORT ?? '3124';
const repo = makeRepo();
const generated = runCli(['generate'], { ...process.env, ...repo.env });
if (generated.exitCode !== 0) {
  process.stderr.write(generated.stderr);
  removeTempDirs();
  process.exit(1);
}

const server = spawn('npx', ['next', 'start', '--port', port], {
  env: { ...process.env, ...repo.env },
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
