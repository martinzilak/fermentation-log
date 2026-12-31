// The nightly job (SPEC §10.2): at 03:00 local time, a VACUUM INTO snapshot in
// DATA_DIR/backups/, keeping the last 14, and a full export to
// DATA_DIR/exports/. A night missed while the server was down runs on start-up.
import fs from 'node:fs';
import path from 'node:path';
import { localDate } from '../shared/calc.ts';
import { backupsDir, snapshot } from '../base/server/backup.ts';
import type { DB } from '../base/server/db.ts';
import { writeExport } from './export.ts';

export const NIGHTLY_HOUR = 3;
const KEPT = 14;
const SNAPSHOT = /^ferment-(\d{4})(\d{2})(\d{2})\.db$/;

export interface NightlyDeps {
  db: DB;
  dataDir: string;
  mediaDir: string;
  timeZone: string;
}

export function wallClock(t: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(t))
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  return parts;
}

/** The instant a local wall-clock time occurs in `timeZone`. */
function instant(year: number, month: number, day: number, hour: number, timeZone: string): number {
  const wanted = Date.UTC(year, month - 1, day, hour);
  let t = wanted;
  // Two passes settle the offset, including on a DST change day.
  for (let i = 0; i < 2; i++) {
    const w = wallClock(t, timeZone);
    t += wanted - Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  }
  return t;
}

/** The next NIGHTLY_HOUR:00 local time after `now`. */
export function nextNightly(now: Date, timeZone: string): Date {
  const w = wallClock(now.getTime(), timeZone);
  const today = instant(w.year, w.month, w.day, NIGHTLY_HOUR, timeZone);
  if (today > now.getTime()) return new Date(today);
  const tomorrow = new Date(Date.UTC(w.year, w.month - 1, w.day + 1));
  return new Date(instant(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), NIGHTLY_HOUR, timeZone));
}

/** The nightly snapshot for a local date (YYYY-MM-DD). Returns its name. */
export function nightlyBackup(db: DB, dataDir: string, date: string): string {
  const name = `ferment-${date.replaceAll('-', '')}.db`;
  snapshot(db, backupsDir(dataDir), name, { like: SNAPSHOT, keep: KEPT });
  return name;
}

/** The local date of the newest nightly snapshot, if any. */
export function lastNightly(dataDir: string): string | null {
  if (!fs.existsSync(backupsDir(dataDir))) return null;
  const days = fs.readdirSync(backupsDir(dataDir)).flatMap((f) => SNAPSHOT.exec(f)?.slice(1).join('-') ?? []);
  return days.sort().at(-1) ?? null;
}

/** Whether tonight's run (the latest NIGHTLY_HOUR:00 already past) has no snapshot. */
export function missedNightly(now: Date, timeZone: string, dataDir: string): boolean {
  const w = wallClock(now.getTime(), timeZone);
  const due = w.hour >= NIGHTLY_HOUR ? localDate(now.toISOString(), timeZone) : localDate(new Date(now.getTime() - 86_400_000).toISOString(), timeZone);
  const last = lastNightly(dataDir);
  return last === null || last < due;
}

export function runNightly({ db, dataDir, mediaDir, timeZone }: NightlyDeps, now = new Date()): void {
  // The backup first, as it matters most; neither may cost the other.
  try {
    console.log(`Nightly backup: ${nightlyBackup(db, dataDir, localDate(now.toISOString(), timeZone))}`);
  } catch (err) {
    console.error('Nightly backup failed:', err);
  }
  try {
    console.log(`Nightly export: ${writeExport({ db, mediaDir, timeZone, now }, path.join(dataDir, 'exports'))} files`);
  } catch (err) {
    console.error('Nightly export failed:', err);
  }
}

/** Schedules the nightly job; returns a function that stops it. */
export function startNightly(deps: NightlyDeps): () => void {
  let timer: NodeJS.Timeout | undefined;
  const schedule = () => {
    timer = setTimeout(() => {
      runNightly(deps);
      schedule();
    }, nextNightly(new Date(), deps.timeZone).getTime() - Date.now());
    timer.unref();
  };
  if (missedNightly(new Date(), deps.timeZone, deps.dataDir)) runNightly(deps);
  schedule();
  return () => clearTimeout(timer);
}
