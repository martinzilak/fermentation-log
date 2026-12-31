import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Migration } from './db.ts';
import { openDb } from './db.ts';
import { prepareDb } from './startup.ts';

const migration = (version: number, sql = `CREATE TABLE t${version} (x);`): Migration => ({ version, name: `000${version}_t.sql`, sql });
const BROKEN = 'INSERT INTO nowhere VALUES (1);';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-test-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});
const start = (migrations: Migration[], day = '2026-11-04') => prepareDb('app', dir, new Date(`${day}T06:00:00Z`), migrations).close();
const backups = () => (fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')).sort() : []);

it('takes a snapshot only when a migration is about to run on a database with something in it', () => {
  start([migration(1)]);
  start([migration(1)]);
  expect(backups()).toEqual([]);
  start([migration(1), migration(2)]);
  expect(backups()).toEqual(['app-schema0001-20261104.db']);
  const copy = openDb(path.join(dir, 'backups', backups()[0]!));
  expect(copy.prepare("SELECT name FROM sqlite_master WHERE name LIKE 't_'").pluck().all()).toEqual(['t1']);
  copy.close();
});

it('keeps the snapshot from before a deploy however often a failing start is repeated', () => {
  start([migration(1)]);
  const failing = [migration(1), migration(2), migration(3, BROKEN)];
  for (let i = 0; i < 12; i++) expect(() => start(failing)).toThrow(/nowhere/);
  expect(backups()).toEqual(['app-schema0001-20261104.db', 'app-schema0002-20261104.db']);
});

it('refuses a database that a newer build has changed, and names the snapshot this one can read', () => {
  start([migration(1)]);
  start([migration(1), migration(2)], '2026-11-05');
  expect(() => start([migration(1)], '2026-11-06')).toThrow(/schema 2, but this build knows only 1. Go back to the newer image, or restore backups\/app-schema0001-20261105\.db/);
  start([migration(1), migration(2)], '2026-11-06');
});
