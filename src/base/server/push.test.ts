import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { Hono } from 'hono';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import webpush from 'web-push';
import type { AppEnv } from './auth.ts';
import { openDb, type DB } from './db.ts';
import { answerError } from './http.ts';
import { pushRoutes } from './push-routes.ts';
import { message, webPushSender, type Notice, type PushSender } from './push.ts';

const notice = { title: 'a', body: 'b', url: '/item/1', tag: 'c' };
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const vapid = { publicKey, privateKey, subject: 'mailto:test@example.com' };
const device = { p256dh: publicKey, auth: Buffer.alloc(16).toString('base64url'), origin: null };
const A = 'https://web.push.apple.com/a';
const GONE = 'https://web.push.apple.com/gone';

let db: DB;
let sent: { endpoint: string; notice: Notice }[];
beforeEach(() => {
  db = openDb(':memory:');
  db.exec('CREATE TABLE push_subscriptions (id TEXT PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, author TEXT NOT NULL, origin TEXT)');
  sent = [];
});
afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

function client(on = true) {
  const send: PushSender = async ({ endpoint }, n) => {
    if (endpoint === GONE) return 'gone';
    sent.push({ endpoint, notice: n });
    return 'sent';
  };
  const app = new Hono<AppEnv>();
  app.use('*', (c, next) => (c.set('user', { login: 'me', name: 'Me' }), next()));
  app.route('/', pushRoutes({ config: { vapid: on ? vapid : null }, db, push: on ? send : null, now: () => new Date('2027-01-04T06:00:00Z') }, { title: 'App', body: 'It works.' }));
  app.onError(answerError);
  return (path: string, body: object, headers = {}) => app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });
}
const as = (endpoint: string, auth = 'secret') => ({ id: randomUUID(), endpoint, keys: { p256dh: 'BPublicKey_-', auth } });
const column = (name: string) => db.prepare(`SELECT ${name} FROM push_subscriptions`).pluck().all();

it('refuses to subscribe while the server has no keys', async () => {
  expect((await client(false)('/push/subscribe', as(A))).status).toBe(409);
});

it('keeps a device once, with its newest keys and where it opened the app, until it unsubscribes', async () => {
  const post = client();
  await post('/push/subscribe', as(A));
  expect(column('origin')).toEqual([null]);
  await post('/push/subscribe', as(A, 'newer'), { Origin: 'https://app.example' });
  expect([column('auth'), column('origin')]).toEqual([['newer'], ['https://app.example']]);
  expect((await post('/push/subscribe', as('http://insecure.example/a'))).status).toBe(400);
  await post('/push/unsubscribe', { endpoint: A });
  expect(column('id')).toEqual([]);
});

it('tests one device, and forgets one that is gone', async () => {
  const post = client();
  for (const endpoint of [A, GONE]) await post('/push/subscribe', as(endpoint));
  expect(await (await post('/push/test', { endpoint: A })).json()).toEqual({ sent: true });
  expect(sent).toEqual([{ endpoint: A, notice: { title: 'App', body: 'It works.', url: '/', tag: 'test' } }]);
  expect(await (await post('/push/test', { endpoint: GONE })).json()).toEqual({ sent: false });
  expect(column('endpoint')).toEqual([A]);
});

it('lets the phone show a notification without the service worker, once it knows where the app is', () => {
  expect(JSON.parse(message(notice, 'https://app.example'))).toEqual({ web_push: 8030, notification: { title: 'a', body: 'b', tag: 'c', navigate: 'https://app.example/item/1' } });
  expect(JSON.parse(message(notice, null))).toEqual(notice);
});

it('asks for delivery at once', async () => {
  const request = vi.spyOn(webpush, 'sendNotification').mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  expect(await webPushSender(vapid)({ ...device, endpoint: A }, notice)).toBe('sent');
  expect(request.mock.calls[0]![2]).toMatchObject({ urgency: 'high', timeout: 10_000, TTL: 12 * 3600 });
});

it('gives up on a push service that never answers', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const silent = net.createServer(() => {});
  await new Promise<void>((done) => void silent.listen(0, '127.0.0.1', done));
  const endpoint = `https://127.0.0.1:${(silent.address() as net.AddressInfo).port}/x`;
  expect(await webPushSender(vapid, 50)({ ...device, endpoint }, notice)).toBe('failed');
  expect(errors).toHaveBeenCalledOnce();
  silent.close();
});
