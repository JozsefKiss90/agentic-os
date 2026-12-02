// The read module's view of the move log: `log.md` at the vault root, one line
// per move, newest last.
import fs from 'node:fs';
import path from 'node:path';

/** The move log, inside the vault. */
export const MOVE_LOG_FILE = 'log.md';

/** The move log as text, or null when no move has been made yet. */
export function readMoveLog(vault: string): string | null {
  const file = path.join(vault, MOVE_LOG_FILE);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}
