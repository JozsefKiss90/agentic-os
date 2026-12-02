// Writing a command's files. Every file is written under a temporary name first
// and renamed into place only once all of them are on disk, so a write that
// fails leaves every file as it was.
import fs from 'node:fs';
import path from 'node:path';

export type FileWrite = { path: string; content: string };

/** Writes each file, `path` relative to `root`, all or none. */
export function writeFiles(root: string, writes: readonly FileWrite[], label: string): void {
  const staged: { temp: string; final: string }[] = [];
  try {
    for (const write of writes) {
      const final = path.join(root, write.path);
      fs.mkdirSync(path.dirname(final), { recursive: true });
      const temp = path.join(path.dirname(final), `.${path.basename(final)}.${label}-${process.pid}.tmp`);
      staged.push({ temp, final });
      fs.writeFileSync(temp, write.content);
    }
  } catch (error) {
    for (const { temp } of staged) fs.rmSync(temp, { force: true });
    throw error;
  }
  for (const { temp, final } of staged) fs.renameSync(temp, final);
}
