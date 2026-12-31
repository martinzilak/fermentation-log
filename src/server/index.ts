import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { startNightly } from './nightly.ts';
import { runNudges } from './nudges.ts';
import { webPushSender } from '../base/server/push.ts';
import { startScheduler } from '../base/server/scheduler.ts';
import { prepareDb } from '../base/server/startup.ts';
import { MIGRATIONS } from './migrations.ts';

function orRefuse<T>(run: () => T): T {
  try {
    return run();
  } catch (err) {
    console.error(`Refusing to start: ${(err as Error).message}`);
    process.exit(1);
  }
}
const config = orRefuse(loadConfig);
const db = orRefuse(() => prepareDb('ferment', config.dataDir, new Date(), MIGRATIONS));
fs.mkdirSync(path.join(config.dataDir, 'media'), { recursive: true });

if (config.devUser) console.warn(`DEV MODE: every request acts as ${config.devUser}`);

// dist/web relative to the package root, from both src/server and dist/server.
const webDir = fileURLToPath(new URL('../../dist/web', import.meta.url));
const push = config.vapid ? webPushSender(config.vapid) : null;
if (!push) console.log('Reminders are off: VAPID keys are not set.');
const app = createApp({
  config,
  db,
  push,
  mediaDir: path.join(config.dataDir, 'media'),
  ...(fs.existsSync(path.join(webDir, 'index.html')) ? { webDir } : {}),
});
let stopNightly = () => {};
let stopScheduler = () => {};
const server = serve({ fetch: app.fetch, port: config.port, hostname: config.bindHost }, (info) => {
  console.log(`Listening on ${info.address}:${info.port}`);
  stopNightly = startNightly({ db, dataDir: config.dataDir, mediaDir: path.join(config.dataDir, 'media'), timeZone: config.timeZone });
  if (push) stopScheduler = startScheduler(() => runNudges({ db, timeZone: config.timeZone, send: push }));
});

function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  stopNightly();
  stopScheduler();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
