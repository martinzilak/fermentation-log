// Notifications on this device. Enabling needs a tap (iOS asks for permission
// only then), the server reachable once, and on an iPhone the app installed to
// the Home Screen: Safari in a tab has no Web Push.

export type PushState = 'unsupported' | 'not-installed' | 'no-server-keys' | 'denied' | 'off' | 'on';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export interface PushOptions {
  /** Sends JSON to the app's server, and throws when that fails. */
  post: (url: string, body: unknown) => Promise<unknown>;
  /** What to say when the phone's push service refuses, given its reason. */
  refused: (why: string) => string;
}

export function devicePush({ post, refused }: PushOptions) {
  const register = (sub: PushSubscription) => {
    const { keys } = sub.toJSON();
    return post('/api/push/subscribe', { id: crypto.randomUUID(), endpoint: sub.endpoint, keys });
  };

  async function pushState(publicKey: string | null): Promise<PushState> {
    if (!supported()) return isIos() && !installed() ? 'not-installed' : 'unsupported';
    if (!publicKey) return 'no-server-keys';
    if (Notification.permission === 'denied') return 'denied';
    const sub = await current();
    // Tells the server again, in case it lost the subscription (a restored backup).
    if (sub) await register(sub).catch(() => undefined);
    return sub ? 'on' : 'off';
  }

  /** Tells the server about this device at every start, as an updated one may ask for more than it knew. */
  async function renewPush(): Promise<void> {
    if (!supported() || Notification.permission !== 'granted') return;
    const sub = await current();
    if (sub) await register(sub);
  }

  /** Call from a tap. Resolves to the state afterwards. */
  async function enablePush(publicKey: string): Promise<PushState> {
    if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'off';
    const reg = await navigator.serviceWorker.ready;
    let sub: PushSubscription;
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlBytes(publicKey) });
    } catch (err) {
      // Permission was granted, so this is the phone's push service (the iOS Simulator has none).
      throw new Error(refused(err instanceof Error ? err.message : String(err)));
    }
    try {
      await register(sub);
    } catch (err) {
      await sub.unsubscribe();
      throw err;
    }
    return 'on';
  }

  async function disablePush(): Promise<void> {
    const sub = await current();
    if (!sub) return;
    await post('/api/push/unsubscribe', { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  /** How the server knows this device; null while notifications are off here. */
  const pushEndpoint = async (): Promise<string | null> => (supported() ? ((await current())?.endpoint ?? null) : null);

  /** Whether the server could send this device a test reminder. */
  async function testPush(): Promise<boolean> {
    const sub = await current();
    if (!sub) return false;
    return ((await post('/api/push/test', { endpoint: sub.endpoint })) as { sent: boolean }).sent;
  }

  return { pushState, renewPush, enablePush, disablePush, pushEndpoint, testPush };
}

function base64UrlBytes(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
