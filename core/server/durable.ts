/** Forcing files and renames onto the disk, so that a power cut cannot undo them or change their order. */
import { closeSync, fsyncSync, openSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function syncFile(file: string): void {
  // Windows can only sync a file opened for writing.
  const descriptor = openSync(file, 'r+');
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
}

/** Makes the renames, new files and deletions in these directories durable. Windows has no such call for a directory. */
export function syncDirectories(directories: string[]): void {
  if (process.platform === 'win32') return;
  for (const directory of new Set(directories.map((name) => path.resolve(name)))) {
    const descriptor = openSync(directory, 'r');
    try {
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
  }
}

/** Syncs a directory and everything in it. */
export function syncTree(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) syncTree(child);
    else syncFile(child);
  }
  syncDirectories([directory]);
}

/** Creates or replaces a small file so that after a power cut it is either the old one or the new one, never half of it. */
export function writeFileDurably(file: string, content: string): void {
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, content);
  syncFile(temporary);
  renameSync(temporary, file);
  syncDirectories([path.dirname(file)]);
}
