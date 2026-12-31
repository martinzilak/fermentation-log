import { expect, it } from 'vitest';
import { loadConfig } from './config.ts';

const production = { NODE_ENV: 'production', TZ: 'Europe/Berlin', ALLOWED_LOGINS: 'owner@example.com, Second@Example.com' };

it('defaults to loopback on port 3000 and /data', () => {
  expect(loadConfig(production)).toMatchObject({ bindHost: '127.0.0.1', port: 3000, dataDir: '/data', timeZone: 'Europe/Berlin', vapid: null, devUser: null });
  expect([...loadConfig(production).allowedLogins]).toEqual(['owner@example.com', 'second@example.com']);
});

it('refuses a developer, nobody at all and a bad port in production', () => {
  expect(() => loadConfig({ ...production, DEV_USER: 'x@example.com' })).toThrow(/DEV_USER/);
  expect(() => loadConfig({ ...production, ALLOWED_LOGINS: '' })).toThrow(/ALLOWED_LOGINS/);
  expect(() => loadConfig({ ...production, PORT: 'x' })).toThrow(/PORT/);
});

it('requires a time zone in production unless the app has its own, rather than taking UTC', () => {
  expect(() => loadConfig({ ...production, TZ: undefined })).toThrow(/TZ is required/);
  expect(() => loadConfig({ ...production, TZ: 'Europe/Nowhere' })).toThrow(/Invalid TZ/);
  expect(loadConfig({ ...production, TZ: undefined }, 'Europe/Prague').timeZone).toBe('Europe/Prague');
  expect(loadConfig(production, 'Europe/Prague').timeZone).toBe('Europe/Berlin');
  expect(loadConfig({}).timeZone).toBe('UTC');
});

it('takes all three VAPID keys or none', () => {
  const keys = { VAPID_PUBLIC_KEY: 'p', VAPID_PRIVATE_KEY: 'k', VAPID_SUBJECT: 'mailto:me@example.com' };
  expect(() => loadConfig({ VAPID_PUBLIC_KEY: 'p' })).toThrow(/VAPID/);
  expect(() => loadConfig({ ...keys, VAPID_SUBJECT: 'me' })).toThrow(/mailto/);
  expect(loadConfig(keys).vapid).toEqual({ publicKey: 'p', privateKey: 'k', subject: 'mailto:me@example.com' });
});
