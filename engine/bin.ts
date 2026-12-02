// Entry point for the npm scripts: runs one command and exits with its code.
import { runCli } from './cli';

const result = runCli(process.argv.slice(2));
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode = result.exitCode;
