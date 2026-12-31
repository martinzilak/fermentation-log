import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { snapshot } from './backup.ts';
import { checkWritable, migrate, openDb, readMigrations, type Migration } from './db.ts';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'base-test-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const settings: Migration = { version: 1, name: '0001_settings.sql', sql: 'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);' };
const parent: Migration = { version: 1, name: '0001_p.sql', sql: 'CREATE TABLE p (id PRIMARY KEY); CREATE TABLE c (p_id REFERENCES p (id) ON DELETE CASCADE);' };

it('reads migrations in order, with their code, and refuses what doesn’t fit', () => {
  const write = (name: string) => fs.writeFileSync(path.join(dir, name), 'SELECT 1;');
  ['0002_b.sql', '0001_a.sql', 'notes.md'].forEach(write);
  const code = () => {};
  expect(readMigrations(dir, { 2: code }).map((m) => [m.version, m.name, m.data])).toEqual([[1, '0001_a.sql', undefined], [2, '0002_b.sql', code]]);
  expect(() => readMigrations(dir, { 3: code })).toThrow(/3 has no .sql/);
  write('0002_c.sql');
  expect(() => readMigrations(dir)).toThrow(/Duplicate/);
  write('c.sql');
  expect(() => readMigrations(dir)).toThrow(/Bad migration/);
});

it('applies each migration once, the SQL and then the code, and rolls back one that fails in either', () => {
  const db = openDb(':memory:');
  const filled = { version: 2, name: '0002_fill.sql', sql: 'CREATE TABLE a (x);', data: (d: typeof db) => void d.exec('INSERT INTO a VALUES (1)') };
  expect(migrate(db, [settings, filled])).toEqual(['0001_settings.sql', '0002_fill.sql']);
  expect(migrate(db, [settings, filled])).toEqual([]);
  expect(db.prepare('SELECT x FROM a').pluck().all()).toEqual([1]);
  const broken = { version: 3, name: '0003_b.sql', sql: 'CREATE TABLE b (x);', data: () => { throw new Error('no such luck'); } };
  expect(() => migrate(db, [settings, filled, broken])).toThrow(/no such luck/);
  expect(db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE name = 'b'").pluck().get()).toBe(0);
  expect(db.prepare('SELECT MAX(version) FROM schema_migrations').pluck().get()).toBe(2);
});

it('lets a migration rebuild a parent table without cascading, and enforces references again after', () => {
  const db = openDb(':memory:');
  migrate(db, [parent]);
  db.exec("INSERT INTO p VALUES ('x'); INSERT INTO c VALUES ('x');");
  const rebuild = { version: 2, name: '0002_r.sql', sql: 'CREATE TABLE p2 (id PRIMARY KEY, extra); INSERT INTO p2 (id) SELECT id FROM p; DROP TABLE p; ALTER TABLE p2 RENAME TO p;' };
  migrate(db, [parent, rebuild]);
  expect(db.prepare('SELECT COUNT(*) FROM c').pluck().get()).toBe(1);
  expect(() => db.exec("INSERT INTO c VALUES ('missing')")).toThrow();
});

it('refuses a migration that leaves a dangling reference', () => {
  const db = openDb(':memory:');
  const dangling = { version: 2, name: '0002_bad.sql', sql: "INSERT INTO c VALUES ('missing');" };
  expect(() => migrate(db, [parent, dangling])).toThrow(/broken reference/);
  expect(db.prepare('SELECT COUNT(*) FROM c').pluck().get()).toBe(0);
  expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
});

it('tells whether the database can be written, without leaving a trace', () => {
  const file = path.join(dir, 'app.db');
  const db = openDb(file);
  migrate(db, [settings]);
  checkWritable(db);
  checkWritable(db);
  expect(db.prepare('SELECT COUNT(*) FROM settings').pluck().get()).toBe(0);
  db.close();
  const readonly = new Database(file, { readonly: true });
  expect(() => checkWritable(readonly)).toThrow();
  readonly.close();
});

it('writes a readable snapshot, keeps only the newest and leaves other files alone', () => {
  const db = openDb(path.join(dir, 'app.db'));
  migrate(db, [settings]);
  const backups = path.join(dir, 'backups');
  fs.mkdirSync(backups);
  // What a crash halfway leaves.
  for (const name of ['next.db', 'mine.db']) fs.writeFileSync(path.join(backups, name), 'x');
  for (let i = 1; i <= 5; i++) snapshot(db, backups, `app-${i}.db`, { like: /^app-\d\.db$/, keep: 3 });
  expect(fs.readdirSync(backups).sort()).toEqual(['app-3.db', 'app-4.db', 'app-5.db', 'mine.db']);
  const copy = openDb(path.join(backups, 'app-5.db'));
  expect(copy.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get()).toBe(1);
  copy.close();
  db.close();
});
