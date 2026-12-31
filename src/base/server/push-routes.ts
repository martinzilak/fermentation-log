// Devices that get notifications. Subscribing again updates the device.
import { Hono } from 'hono';
import * as v from 'valibot';
import type { AppEnv } from './auth.ts';
import type { Config } from './config.ts';
import type { DB } from './db.ts';
import { ApiError, jsonBody, meta } from './http.ts';
import { pushTo, type Notice, type PushSender } from './push.ts';

const Endpoint = v.pipe(v.string(), v.url(), v.startsWith('https://'), v.maxLength(2000));
const Key = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]+=*$/), v.maxLength(200));
const Subscribe = v.object({ id: v.pipe(v.string(), v.uuid()), endpoint: Endpoint, keys: v.object({ p256dh: Key, auth: Key }) });
const Device = v.object({ endpoint: Endpoint });

export interface PushContext {
  config: Pick<Config, 'vapid'>;
  db: DB;
  /** Null without VAPID keys. */
  push: PushSender | null;
  now: () => Date;
}

/** `test`: what the app calls itself in a test notification. */
export function pushRoutes(ctx: PushContext, test: Pick<Notice, 'title' | 'body'>) {
  const { db } = ctx;
  const r = new Hono<AppEnv>();
  const sender = () => {
    if (!ctx.push) throw new ApiError(409, 'Notifications are not set up on the server (VAPID keys)');
    return ctx.push;
  };

  r.get('/push', (c) => c.json({ public_key: ctx.config.vapid?.publicKey ?? null }));

  r.post('/push/subscribe', jsonBody(Subscribe), (c) => {
    sender();
    const { id, endpoint, keys } = c.req.valid('json');
    const { now, author } = meta(ctx, c);
    db.prepare(
      `INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, created_at, updated_at, author, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, updated_at = excluded.updated_at, author = excluded.author, origin = excluded.origin`,
    ).run(id, endpoint, keys.p256dh, keys.auth, now, now, author, c.req.header('Origin') ?? null);
    return c.json({ ok: true });
  });

  r.post('/push/unsubscribe', jsonBody(Device), (c) => {
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(c.req.valid('json').endpoint);
    return c.json({ ok: true });
  });

  r.post('/push/test', jsonBody(Device), async (c) => {
    const sent = await pushTo(db, sender(), { ...test, url: '/', tag: 'test' }, c.req.valid('json').endpoint);
    return c.json({ sent: sent > 0 });
  });

  return r;
}
