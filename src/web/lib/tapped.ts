// Opens the screen of a notification that was tapped (public/push-sw.js). The
// tap comes as a message when the app is awake, and else is found in a cache.
// When iOS had closed the app, it drops the tap altogether (seen on 26.5), so
// whatever a notification is about must be on the batch list too.
import { navigate } from './router.ts';

/** Older ones were left by a tap that has long been answered. */
const FRESH_MS = 60_000;
/** The worker may leave it only after the app is back. */
const LOOK_AGAIN_MS = [0, 500, 1500, 4000];

async function take(): Promise<string | null> {
  const cache = await caches.open('tapped');
  const left = await cache.match('/tapped');
  if (!left) return null;
  await cache.delete('/tapped');
  const { url, at } = (await left.json()) as { url: string; at: number };
  return Date.now() - at < FRESH_MS ? url : null;
}

const show = (url: string | null) => {
  if (url !== null && url !== location.pathname) navigate(url);
};

export function openTapped(): void {
  if (!('serviceWorker' in navigator) || !('caches' in window)) return;
  const look = () => {
    if (document.visibilityState !== 'visible') return;
    for (const ms of LOOK_AGAIN_MS) setTimeout(() => void take().then(show, () => undefined), ms);
  };
  navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent<{ tapped?: string } | null>) => {
    if (typeof data?.tapped === 'string') void take().then(() => show(data.tapped!), () => show(data.tapped!));
  });
  navigator.serviceWorker.startMessages();
  document.addEventListener('visibilitychange', look);
  look();
}
