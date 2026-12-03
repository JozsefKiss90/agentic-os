// The brain store's markdown reader. Adapted from FounderOS
// (https://github.com/Bennettxai/FounderOS), commit e26392c,
// lib/connectors/gbrain.ts (`walkMarkdown` and `readStoreNotes`). MIT licence,
// Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// Changed here: only the reader is taken. The provider that runs the `gbrain`
// CLI (status, search, overview, stats and capture, which writes) is left
// behind, so nothing here runs a command. The store is passed in, not read
// from FounderOS's stores module. The walk follows no link: a symbolic link,
// to a file or a folder, is passed over, and every file read is checked to lie
// inside the store, so the reader cannot be led outside the folder it was
// pointed at. Each page carries its modification time, read with the walk.
// It lives in the read module because every file the engine reads is read
// here, though the store lies outside the vault and the repo.
import fs from 'node:fs';
import path from 'node:path';

export type StorePage = {
  /** The path inside the store, with forward slashes. */
  path: string;
  content: string;
  /** Last modification, in milliseconds since the epoch. */
  mtimeMs: number;
};

/** Whether the store is a folder that can be read; a missing path, a file or an unreadable folder is not. */
export function storeIsFolder(store: string): boolean {
  try {
    return fs.statSync(store).isDirectory();
  } catch {
    return false;
  }
}

/** True when `file` lies inside `root`, which is a real path. */
function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function walkMarkdown(root: string, dir: string, files: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    // A Dirent describes the entry itself, so a link is neither a folder nor a file here.
    if (entry.isDirectory()) walkMarkdown(root, full, files);
    else if (entry.isFile() && entry.name.endsWith('.md') && inside(root, full)) files.push(full);
  }
  return files;
}

/** Every markdown page in the store, in path order; a file that cannot be read is skipped. */
export function readStorePages(store: string): StorePage[] {
  let root: string;
  try {
    root = fs.realpathSync(store);
  } catch {
    return [];
  }
  const pages: StorePage[] = [];
  for (const file of walkMarkdown(root, root)) {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) continue;
      pages.push({
        path: path.relative(root, file).split(path.sep).join('/'),
        content: fs.readFileSync(file, 'utf8'),
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // unreadable file: skip it
    }
  }
  return pages.sort((a, b) => a.path.localeCompare(b.path));
}
