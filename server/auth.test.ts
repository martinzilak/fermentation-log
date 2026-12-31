import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeHeaderName, isLoopback, tailscaleAuth, type AppEnv } from './auth.ts';

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

function as(peer: string | undefined, headers: Record<string, string> = {}, devUser: string | null = null) {
  const app = new Hono<AppEnv>();
  app.use('*', tailscaleAuth({ devUser, allowedLogins: new Set(['owner@example.com', 'second@example.com']) }, () => peer));
  app.get('/me', (c) => c.json(c.get('user')));
  return app.request('/me', { headers });
}
const login = { 'Tailscale-User-Login': 'Owner@example.com' };

describe('isLoopback', () => {
  it.each([['127.0.0.1', true], ['127.8.8.8', true], ['::1', true], ['::ffff:127.0.0.1', true], ['172.17.0.1', false], ['::ffff:10.0.0.2', false], ['', false], [undefined, false]])('%s → %s', (address, expected) => {
    expect(isLoopback(address)).toBe(expected);
  });
});

describe('decodeHeaderName', () => {
  it('decodes RFC 2047 Q and B encoded-words, and leaves the rest', () => {
    expect(decodeHeaderName('=?utf-8?q?J=C3=A1n_=C4=8Cern=C3=BD?=')).toBe('Ján Černý');
    expect(decodeHeaderName(`=?UTF-8?B?${Buffer.from('Černý').toString('base64')}?=`)).toBe('Černý');
    expect(decodeHeaderName('Plain Name')).toBe('Plain Name');
    expect(decodeHeaderName('=?nope?q?x?=')).toBe('=?nope?q?x?=');
  });
});

describe('sign-in', () => {
  it('takes the identity Serve adds, from a loopback peer', async () => {
    const res = await as('127.0.0.1', { ...login, 'Tailscale-User-Name': '=?utf-8?q?J=C3=A1n?=' });
    expect(await res.json()).toEqual({ login: 'Owner@example.com', name: 'Ján' });
  });
  it('goes by the login without a name', async () => {
    expect(await (await as('::1', { 'Tailscale-User-Login': 'second@example.com' })).json()).toEqual({ login: 'second@example.com', name: 'second@example.com' });
  });
  it('refuses any other peer, whatever it says, and a peer it can’t tell', async () => {
    for (const peer of ['172.17.0.1', '192.168.1.20', undefined]) expect((await as(peer, login)).status).toBe(403);
  });
  it('refuses without an identity, and one that isn’t allowed', async () => {
    const none = await as('127.0.0.1');
    expect([none.status, await none.text()]).toEqual([403, expect.stringContaining('Tagged devices')]);
    expect((await as('127.0.0.1', { 'Tailscale-User-Login': 'stranger@example.com' })).status).toBe(403);
  });
  it('acts as the developer without headers', async () => {
    expect(await (await as(undefined, {}, 'dev@example.com')).json()).toEqual({ login: 'dev@example.com', name: 'dev@example.com' });
  });
});
