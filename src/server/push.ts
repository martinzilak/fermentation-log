// Web Push (SPEC §9). The server sends to the device's push service (Apple's,
// for an iPhone), which delivers even while the phone is off the tailnet. A
// device that has unsubscribed answers 404 or 410, and its subscription goes.
import webpush from 'web-push';
import type { Config } from './config.ts';
import type { DB } from './db.ts';

export interface Notice {
  title: string;
  body: string;
  /** Opened on tap. */
  url: string;
  /** A newer notice with the same tag replaces the older one. */
  tag: string;
  /** For what soon says nothing any more: not delivered after this many seconds. */
  ttl_s?: number;
}

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Where the device opened the app; null until it has registered with a server that asks. */
  origin: string | null;
}

/**
 * Declarative Web Push: the phone shows the notification itself. An ordinary
 * push goes into a queue, and iOS starts the app in the background to fetch it;
 * when it doesn't, the push waits there until a later one gets through (seen in
 * the sibling app, 2026-12-30). WebKit takes only a full address, and drops a message
 * it can't read. Browsers that don't know the format hand it to the worker.
 */
export const message = ({ title, body, tag, url }: Omit<Notice, 'ttl_s'>, origin: string | null) =>
  JSON.stringify(origin === null ? { title, body, tag, url } : { web_push: 8030, notification: { title, body, tag, navigate: new URL(url, origin).href } });

export type PushResult = 'sent' | 'gone' | 'failed';
export type PushSender = (sub: Subscription, notice: Notice) => Promise<PushResult>;

/** `timeout`: a push service that never answers would hold up everything else the scheduler does. */
export function webPushSender(vapid: NonNullable<Config['vapid']>, timeout = 10_000): PushSender {
  return async (sub, { ttl_s, ...notice }) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, message(notice, sub.origin), {
        vapidDetails: vapid,
        timeout,
        // A reminder older than half a day is no use.
        TTL: ttl_s ?? 12 * 3600,
        // Everything here has its time. With less, the push service may hold it back to save the phone's battery.
        urgency: 'high',
      });
      return 'sent';
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return 'gone';
      // The endpoint is a capability, so only its host is logged.
      console.error(`Push to ${new URL(sub.endpoint).host} failed: ${status ?? (err as Error).message}`);
      return 'failed';
    }
  };
}

/** Sends to every subscription, or to one endpoint; drops the gone ones. Returns how many were sent. */
export async function pushTo(db: DB, send: PushSender, notice: Notice, endpoint?: string): Promise<number> {
  const subs = (
    endpoint
      ? db.prepare('SELECT endpoint, p256dh, auth, origin FROM push_subscriptions WHERE endpoint = ?').all(endpoint)
      : db.prepare('SELECT endpoint, p256dh, auth, origin FROM push_subscriptions').all()
  ) as Subscription[];
  let sent = 0;
  for (const sub of subs) {
    const result = await send(sub, notice);
    if (result === 'sent') sent++;
    if (result === 'gone') db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
  }
  return sent;
}
