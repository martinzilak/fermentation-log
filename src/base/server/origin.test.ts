import { Hono } from 'hono';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sameOriginWrites } from './origin.ts';

const app = new Hono();
app.use('*', sameOriginWrites({ anyBody: new Set(['/token']), typeFor: (p) => (p === '/photo' ? 'image/jpeg' : null) }));
app.all('*', (c) => c.text('through'));

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const OWN = 'https://app.example.ts.net';
async function send(path = '/', { origin = OWN, type = 'application/json', method = 'POST', body = '{}' as string | null }: { origin?: string | null; type?: string; method?: string; body?: string | null } = {}) {
  const headers = { ...(origin === null ? {} : { Origin: origin }), ...(body === null ? {} : { 'Content-Type': type, 'Content-Length': String(body.length) }) };
  return (await app.request(`http://app.example.ts.net${path}`, { method, headers, body })).status;
}

it("accepts the app's own origin, whatever the scheme (Serve ends TLS), and none, as native apps send", async () => {
  expect(await send()).toBe(200);
  expect(await send('/', { origin: null })).toBe(200);
});
it.each(['https://evil.example', 'https://other.example.ts.net', 'https://app.example.ts.net.evil.example', 'null'])('refuses %s', async (origin) => {
  expect(await send('/', { origin })).toBe(403);
  expect(await send('/', { origin, method: 'DELETE', body: null })).toBe(403);
});
it('refuses a body a cross-site form could send, except where a token is needed too', async () => {
  const type = 'application/x-www-form-urlencoded';
  expect(await send('/', { type })).toBe(415);
  expect(await send('/token', { type })).toBe(200);
});
it('takes a path’s own type there only, and nothing else there', async () => {
  expect(await send('/photo', { type: 'image/jpeg' })).toBe(200);
  expect(await send('/photo')).toBe(415);
  expect(await send('/', { type: 'image/jpeg' })).toBe(415);
});
it('takes a write without a body, and leaves reads alone', async () => {
  expect(await send('/', { method: 'DELETE', body: null })).toBe(200);
  expect(await send('/', { method: 'GET', body: null, origin: 'https://evil.example' })).toBe(200);
});
it('never answers a CORS preflight', async () => {
  const res = await app.request('http://app.example.ts.net/', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  expect([res.status, res.headers.get('access-control-allow-origin')]).toEqual([403, null]);
});
