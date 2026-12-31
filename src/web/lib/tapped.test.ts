import fs from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The worker's script and the app's side of a tap, against a made-up browser.
const worker = fs.readFileSync(new URL('../public/push-sw.js', import.meta.url), 'utf8');

let kept: Map<string, Response>;
let onMessage: ((e: { data: unknown }) => void) | null;
const caches = { open: async () => ({ put: async (k: string, r: Response) => void kept.set(k, r), match: async (k: string) => kept.get(k), delete: async (k: string) => kept.delete(k) }) };

async function tap(url: string, windows: object[]) {
  const on: Record<string, (e: object) => void> = {};
  const openWindow = vi.fn(async () => null);
  const self = { addEventListener: (type: string, f: (e: object) => void) => (on[type] = f), clients: { matchAll: async () => windows, openWindow }, registration: {} };
  new Function('self', 'caches', worker)(self, caches);
  let done: Promise<unknown> = Promise.resolve();
  on.notificationclick!({ notification: { close() {}, data: { url } }, waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return openWindow;
}

/** The app starting at a path; what it opens is in `location.pathname`. */
async function start(path: string) {
  vi.resetModules();
  const location = { pathname: path };
  const listen = { addEventListener: () => undefined };
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', { state: null, pushState: (_: unknown, __: string, to: string) => void (location.pathname = to) });
  vi.stubGlobal('window', { ...listen, caches, scrollTo: () => undefined });
  vi.stubGlobal('caches', caches);
  vi.stubGlobal('document', { ...listen, visibilityState: 'visible' });
  vi.stubGlobal('navigator', { serviceWorker: { addEventListener: (_: string, f: typeof onMessage) => (onMessage = f), startMessages: () => undefined } });
  (await import('./tapped.ts')).openTapped();
  return location;
}
const settle = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  kept = new Map();
  onMessage = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('opens the screen in an app that is awake, once', async () => {
  const app = await start('/');
  await settle(5000);
  const openWindow = await tap('/b/1', [{ postMessage: (data: unknown) => onMessage!({ data }), focus: async () => null }]);
  await settle(0);
  expect(app.pathname).toBe('/b/1');
  expect(openWindow).not.toHaveBeenCalled();
  app.pathname = '/';
  expect((await start('/')).pathname).toBe('/');
  await settle(5000);
  expect(kept.size).toBe(0);
});

it('finds the screen by itself when the message is lost, also when it was left after the start', async () => {
  const app = await start('/');
  await settle(1000);
  await tap('/b/1', [{ postMessage: () => undefined, focus: async () => null }]);
  await settle(1000);
  expect(app.pathname).toBe('/b/1');
});

it('opens a window without one, or when the one there can’t come to the front', async () => {
  expect(await tap('/b/1', [])).toHaveBeenCalledWith('/b/1');
  expect(await tap('/b/1', [{ postMessage: () => undefined, focus: async () => Promise.reject(new Error('not active')) }])).toHaveBeenCalledWith('/b/1');
});

it('leaves an old tap alone', async () => {
  await tap('/b/1', []);
  await settle(120_000);
  const app = await start('/');
  await settle(5000);
  expect(app.pathname).toBe('/');
});
