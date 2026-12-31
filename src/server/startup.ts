// Opens the database when the server starts: a snapshot before the migrations
// a deploy brings, and no start at all on a database this build is too old for.
import fs from 'node:fs';
import path from 'node:path';
import { backupsDir, snapshot } from './backup.ts';
import { migrate, openDb, pendingMigrations, readMigrations, type DB, type Migration } from './db.ts';

const KEPT = 10;

const schemaVersion = (db: DB) => db.prepare('SELECT COALESCE(MAX(version), 0) FROM schema_migrations').pluck().get() as number;

/** `app`: what the database (`<app>.db`) and its snapshots are called. */
export function prepareDb(app: string, dataDir: string, now: Date, migrations: Migration[] = readMigrations()): DB {
  /** Named after the schema it holds, so a rollback finds the one its build can read. */
  const prefix = (version: number) => `${app}-schema${String(version).padStart(4, '0')}-`;
  const like = new RegExp(`^${app}-schema\\d{4}-\\d{8}\\.db$`);
  const dir = backupsDir(dataDir);
  /** The newest snapshot with this schema. */
  const snapshotOf = (version: number): string | null => {
    if (!fs.existsSync(dir)) return null;
    return fs.readdirSync(dir).filter((f) => like.test(f) && f.startsWith(prefix(version))).sort().at(-1) ?? null;
  };

  fs.mkdirSync(dataDir, { recursive: true });
  const db = openDb(path.join(dataDir, `${app}.db`));
  const pending = pendingMigrations(db, migrations);
  const version = schemaVersion(db);
  const known = migrations.at(-1)?.version ?? 0;
  if (version > known) {
    db.close();
    const fitting = snapshotOf(known);
    throw new Error(`the database has schema ${version}, but this build knows only ${known}. Deploy the newer build again, or restore ${fitting ? `backups/${fitting}` : 'a backup from before it'}`);
  }
  // Once a day for each schema: a start that fails again and again must not push the good ones out.
  const name = `${prefix(version)}${now.toISOString().slice(0, 10).replaceAll('-', '')}.db`;
  if (version > 0 && pending.length && !fs.existsSync(path.join(dir, name))) {
    snapshot(db, dir, name, { like, keep: KEPT });
    console.log(`Backup before the migrations: ${name}`);
  }
  const applied = migrate(db, migrations);
  if (applied.length) console.log(`Applied migrations: ${applied.join(', ')}`);
  return db;
}
