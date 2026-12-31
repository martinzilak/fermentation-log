import { Hono } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { tailscaleAuth, type AppEnv, type PeerResolver } from '../base/server/auth.ts';
import type { Config } from '../base/server/config.ts';
import type { DB } from '../base/server/db.ts';
import { answerError, healthz } from '../base/server/http.ts';
import type { AppContext } from './http.ts';
import { batchRoutes } from './routes/batches.ts';
import { exportRoutes } from './routes/export.ts';
import { webPushSender, type PushSender } from '../base/server/push.ts';
import { sameOriginWrites } from '../base/server/origin.ts';
import { mediaRoutes, UPLOAD_PATH } from './routes/media.ts';
import { pushRoutes } from '../base/server/push-routes.ts';
import { recipeRoutes } from './routes/recipes.ts';
import { referenceRoutes } from './routes/reference.ts';
import { reminderRoutes } from './routes/reminders.ts';
import { webRoutes } from '../base/server/web.ts';

const defaultPeer: PeerResolver = (c) => getConnInfo(c).remote.address;

export interface AppDeps {
  config: Config;
  db: DB;
  mediaDir: string;
  /** The built PWA; without it (API-only dev) `/` explains how to run the client. */
  webDir?: string;
  getPeer?: PeerResolver;
  now?: () => Date;
  /** Sends Web Push; by default through the push services, when the VAPID keys are set. */
  push?: PushSender | null;
}

export function createApp({ config, db, mediaDir, webDir, getPeer = defaultPeer, now = () => new Date(), push }: AppDeps) {
  const ctx: AppContext = { config, db, mediaDir, now, push: push === undefined ? (config.vapid ? webPushSender(config.vapid) : null) : push };
  const app = new Hono<AppEnv>();

  app.get('/healthz', healthz(db));

  app.use('*', tailscaleAuth(config, getPeer));
  app.use('*', sameOriginWrites({ typeFor: (p) => (UPLOAD_PATH.test(p) ? 'multipart/form-data' : null) }));

  app.get('/api/me', (c) => c.json(c.get('user')));
  app.route('/api', batchRoutes(ctx));
  app.route('/api', referenceRoutes(ctx));
  app.route('/api', exportRoutes(ctx));
  app.route('/api', recipeRoutes(ctx));
  app.route('/api', reminderRoutes(ctx));
  app.route('/api', pushRoutes(ctx, { title: 'Fermentation Log', body: 'Reminders work on this device.' }));
  app.route('/', mediaRoutes(ctx));

  if (webDir) app.route('/', webRoutes(webDir, ['/api/', '/media/']));
  else app.get('/', (c) => c.text('The web client is not built here. Run `npm run dev:web` and open its URL.'));

  app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Not found' }, 404) : c.text('Not found', 404)));

  app.onError(answerError);

  return app;
}
