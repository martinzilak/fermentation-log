import { Hono } from 'hono';
import * as v from 'valibot';
import { afterEach, expect, it, vi } from 'vitest';
import { openDb } from './db.ts';
import { answerError, ApiError, healthz, jsonBody } from './http.ts';

afterEach(() => void vi.restoreAllMocks());
const db = openDb(':memory:');
db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE t (id PRIMARY KEY, n CHECK (n > 0))');

const app = new Hono();
app.get('/healthz', healthz(db));
app.post('/t', jsonBody(v.object({ id: v.string(), n: v.pipe(v.number(), v.integer('Enter a whole number')) })), (c) => {
  const { id, n } = c.req.valid('json');
  db.prepare('INSERT INTO t VALUES (?, ?)').run(id, n);
  return c.json({ ok: true });
});
app.get('/gone', () => { throw new ApiError(404, 'Not here', [{ path: 'id', message: 'unknown' }]); });
app.get('/bug', () => { throw new Error('secret detail'); });
app.onError(answerError);
const post = async (body: object) => {
  const res = await app.request('/t', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  return [res.status, ((await res.json()) as { error?: string }).error];
};

it('says what is wrong with a body in our words, and never in the library’s', async () => {
  expect(await post({ id: 'a', n: 1.5 })).toEqual([400, 'Enter a whole number']);
  expect(await post({ id: 1, n: 1 })).toEqual([400, 'Something entered isn’t valid']);
});
it('answers a broken constraint as the client’s error', async () => {
  expect(await post({ id: 'a', n: 1 })).toEqual([200, undefined]);
  expect(await post({ id: 'a', n: 1 })).toEqual([409, 'Conflicts with an existing record']);
  expect(await post({ id: 'b', n: 0 })).toEqual([400, 'Value not allowed']);
});
it('passes on its own errors, and only logs a bug', async () => {
  expect(await (await app.request('/gone')).json()).toEqual({ error: 'Not here', issues: [{ path: 'id', message: 'unknown' }] });
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await app.request('/bug');
  expect([res.status, await res.text()]).toEqual([500, expect.not.stringContaining('secret')]);
  expect(errors).toHaveBeenCalledOnce();
});
it('fails the health check when the database can’t be written', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await app.request('/healthz')).status).toBe(200);
  db.pragma('query_only = ON');
  expect((await app.request('/healthz')).status).toBe(503);
  db.pragma('query_only = OFF');
  expect(errors).toHaveBeenCalledOnce();
});
