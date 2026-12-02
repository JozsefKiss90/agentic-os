// Writing a command's files, all or none. Every file is written under a
// temporary name first, and every file it replaces is copied aside, before the
// first one is renamed into place. When a rename fails, the files already
// renamed are put back from their copies, or removed when they are new, so a
// write that fails leaves every file as it was; when one cannot be put back,
// it throws WriteNotUndone, which names it. Once every file is in place the
// copies are removed, and one that cannot be is left behind, as a dot file
// beside its file, rather than reported as a failed write.
import fs from 'node:fs';
import path from 'node:path';

export type FileWrite = { path: string; content: string | Buffer };

/** A write that failed after it changed files it then could not put back. */
export class WriteNotUndone extends Error {}

type Staged = { final: string; temp: string; backup: string | null };

function removeAll(files: readonly string[]): void {
  for (const file of files) fs.rmSync(file, { force: true });
}

/** Writes each file, `path` relative to `root`, all or none. */
export function writeFiles(root: string, writes: readonly FileWrite[], label: string): void {
  const staged: Staged[] = [];
  const temps = () => staged.map(({ temp }) => temp);
  const backups = () => staged.flatMap(({ backup }) => (backup === null ? [] : [backup]));
  try {
    for (const write of writes) {
      const final = path.join(root, write.path);
      fs.mkdirSync(path.dirname(final), { recursive: true });
      const stem = path.join(path.dirname(final), `.${path.basename(final)}.${label}-${process.pid}`);
      const file: Staged = { final, temp: `${stem}.tmp`, backup: null };
      staged.push(file);
      fs.writeFileSync(file.temp, write.content);
      if (fs.existsSync(final)) {
        file.backup = `${stem}.bak`;
        // A folder in the way fails here, before anything is in place.
        fs.copyFileSync(final, file.backup);
      }
    }
  } catch (error) {
    removeAll([...temps(), ...backups()]);
    throw error;
  }

  let placed = 0;
  try {
    for (const { temp, final } of staged) {
      fs.renameSync(temp, final);
      placed += 1;
    }
  } catch (error) {
    const notRestored: string[] = [];
    for (const file of staged.slice(0, placed)) {
      try {
        if (file.backup === null) fs.rmSync(file.final, { force: true });
        else fs.renameSync(file.backup, file.final);
        file.backup = null;
      } catch {
        notRestored.push(file.backup === null ? file.final : `${file.final} (its old text is in ${file.backup})`);
      }
    }
    removeAll(temps());
    removeAll(staged.slice(placed).flatMap(({ backup }) => (backup === null ? [] : [backup])));
    if (notRestored.length > 0) {
      throw new WriteNotUndone(`${(error as Error).message}, and these files were changed and could not be put back: ${notRestored.join(', ')}`);
    }
    throw error;
  }
  // Every file is in place, so the write has happened: a copy aside that cannot
  // be removed is left behind, holding only the replaced text, rather than
  // reported as a failed write.
  for (const backup of backups()) {
    try {
      fs.rmSync(backup, { force: true });
    } catch {
      // Left behind; see above.
    }
  }
}
