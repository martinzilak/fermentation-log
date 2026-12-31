// That the app puts the shared parts to use; what they do is tested in src/base.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config.ts';
import { testApp } from './test-support.ts';

const production = { NODE_ENV: 'production', ALLOWED_LOGINS: 'owner@example.com' };
const ident = { 'Tailscale-User-Login': 'owner@example.com', 'Tailscale-User-Name': 'Owner' };
let t: ReturnType<typeof testApp>;
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => {
  t?.cleanup();
  vi.restoreAllMocks();
});

describe('who gets in', () => {
  it('only the owner through Serve, on every path but the health check', async () => {
    t = testApp(production, () => '127.0.0.1');
    expect((await t.call('GET', '/api/me', undefined, ident)).body).toEqual({ login: 'owner@example.com', name: 'Owner' });
    for (const url of ['/api/me', '/api/batches', '/media/x.jpg', '/']) expect((await t.call('GET', url)).status).toBe(403);
    expect((await t.call('GET', '/healthz')).status).toBe(200);
  });
  it('nobody from another address', async () => {
    t = testApp(production, () => '172.17.0.1');
    expect((await t.call('GET', '/api/me', undefined, ident)).status).toBe(403);
  });
  it('has a time zone of its own', () => {
    expect(loadConfig(production).timeZone).toBe('Europe/Bratislava');
    expect(loadConfig({ ...production, TZ: 'Europe/Berlin' }).timeZone).toBe('Europe/Berlin');
  });
});

describe('writes from other sites', () => {
  const host = 'http://ferment.example.ts.net';
  const url = `${host}/api/batches`;
  const body = () => ({ id: randomUUID(), number: 5 });
  beforeEach(() => {
    t = testApp();
  });

  it('are refused', async () => {
    expect((await t.call('POST', url, body(), { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await t.call('POST', url, body(), { Origin: 'https://ferment.example.ts.net' })).status).toBe(201);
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

it('answers its own pages, and a 404 for a missing photo', async () => {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ferment-web-'));
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><title>app</title>');
  t = testApp(undefined, undefined, webDir);
  expect((await t.call('GET', '/b/0c2f6a54-55c4-4f6b-9d0e-0d0a7b0e6f11')).body).toContain('<title>app</title>');
  expect((await t.call('GET', '/media/nope.jpg')).status).toBe(404);
  fs.rmSync(webDir, { recursive: true, force: true });
});
