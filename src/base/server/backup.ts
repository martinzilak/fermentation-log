import fs from 'node:fs';
import path from 'node:path';
import type { DB } from './db.ts';

export const backupsDir = (dataDir: string) => path.join(dataDir, 'backups');

/**
 * Writes a consistent copy of the database, then keeps only the newest `keep`
 * files that `like` matches, by name. The copy gets its name once it is safely
 * on disk, so a crash never leaves half a backup that looks like a whole one.
 */
export function snapshot(db: DB, dir: string, name: string, { like, keep }: { like: RegExp; keep: number }): void {
  fs.mkdirSync(dir, { recursive: true });
  const next = path.join(dir, 'next.db');
  fs.rmSync(next, { force: true });
  db.prepare('VACUUM INTO ?').run(next);
  const fd = fs.openSync(next, 'r+');
  fs.fsyncSync(fd);
  fs.closeSync(fd);
  fs.renameSync(next, path.join(dir, name));
  const files = fs.readdirSync(dir).filter((f) => like.test(f)).sort();
  for (const old of files.slice(0, -keep)) fs.rmSync(path.join(dir, old));
}
