import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { webRoutes } from './web.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'base-web-'));
fs.mkdirSync(path.join(dir, 'assets'));
fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>app</title>');
fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
fs.writeFileSync(path.join(dir, 'sw.js'), 'self');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const app = webRoutes(dir, ['/api/', '/media/']);

it('serves hashed assets as immutable and the rest revalidated', async () => {
  expect((await app.request('/assets/index-abc123.js')).headers.get('cache-control')).toContain('immutable');
  expect((await app.request('/sw.js')).headers.get('cache-control')).toBe('no-cache');
});
it('answers the app’s own paths with the app', async () => {
  for (const url of ['/', '/settings', '/item/0c2f6a54-55c4-4f6b-9d0e-0d0a7b0e6f11', '/rule/T1.2']) {
    const res = await app.request(url);
    expect([res.status, res.headers.get('cache-control'), await res.text()]).toEqual([200, 'no-cache', expect.stringContaining('<title>app</title>')]);
  }
});
it('keeps 404s for missing files and for the server’s own paths', async () => {
  for (const url of ['/assets/missing.js', '/api/nope', '/media/nope']) expect((await app.request(url)).status).toBe(404);
});
