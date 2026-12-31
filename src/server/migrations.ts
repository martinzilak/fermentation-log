// The app's migrations: the SQL files, and the code some of them need.
import { fileURLToPath } from 'node:url';
import { readMigrations } from '../base/server/db.ts';
import { DATA_MIGRATIONS } from './data-migrations.ts';

// <repo>/migrations, from both src/server (tsx) and dist/server (built).
export const MIGRATIONS = readMigrations(fileURLToPath(new URL('../../migrations', import.meta.url)), DATA_MIGRATIONS);
