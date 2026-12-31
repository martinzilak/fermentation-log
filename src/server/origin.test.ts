import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testApp } from './test-support.ts';

let t: ReturnType<typeof testApp>;
beforeEach(() => {
  t = testApp();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  t.cleanup();
  vi.restoreAllMocks();
});
const host = 'http://ferment.example.ts.net';
const url = `${host}/api/batches`;
const body = () => ({ id: randomUUID(), number: 5 });
const batches = () => t.db.prepare('SELECT COUNT(*) FROM batches').pluck().get();

describe('cross-site writes', () => {
  it("accepts the app's own origin, whatever the scheme (Serve ends TLS)", async () => {
    expect((await t.call('POST', url, body(), { Origin: 'https://ferment.example.ts.net' })).status).toBe(201);
  });
  it('accepts a request without Origin, as native apps send', async () => {
    expect((await t.call('POST', url, body())).status).toBe(201);
  });
  it.each(['https://evil.example', 'https://other.example.ts.net', 'https://ferment.example.ts.net.evil.example', 'null'])('refuses %s', async (Origin) => {
    expect((await t.call('POST', url, body(), { Origin })).status).toBe(403);
    expect(batches()).toBe(0);
  });
  it('refuses a form body, which a cross-site page could send', async () => {
    const res = await t.call('POST', url, 'id=1&number=5', { 'Content-Type': 'application/x-www-form-urlencoded' });
    expect(res.status).toBe(415);
  });
  it('never answers a CORS preflight', async () => {
    const res = await t.call('OPTIONS', url, undefined, { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' });
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('leaves reads alone', async () => {
    expect((await t.call('GET', `${host}/api/me`, undefined, { Origin: 'https://evil.example' })).status).toBe(200);
  });
  it('takes a write without a body, such as a delete', async () => {
    const batch = body();
    await t.call('POST', url, batch);
    expect((await t.call('DELETE', `${url}/${batch.id}`, undefined, { Origin: 'https://ferment.example.ts.net', 'Content-Length': '0' })).status).toBe(204);
  });

  it('takes an upload as multipart from the app only, and multipart nowhere else', async () => {
    const batch = body();
    await t.call('POST', url, batch);
    const event = (await t.call('POST', `${url}/${batch.id}/events`, { id: randomUUID(), type: 'photo' })).body;
    const send = async (to: string, Origin: string) => {
      const form = new FormData();
      form.set('id', randomUUID());
      form.set('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', { type: 'image/jpeg' }));
      const packed = new Response(form);
      const bytes = await packed.arrayBuffer();
      return (await t.app.request(to, { method: 'POST', body: bytes, headers: { Origin, 'Content-Type': packed.headers.get('content-type')!, 'Content-Length': String(bytes.byteLength) } })).status;
    };
    const upload = `${host}/api/events/${event.id}/attachments`;
    expect(await send(upload, 'https://ferment.example.ts.net')).toBe(201);
    expect(await send(upload, 'https://evil.example')).toBe(403);
    expect(await send(url, 'https://ferment.example.ts.net')).toBe(415);
  });
});
