import { afterEach, expect, it, vi } from 'vitest';
import { devicePush } from './push.ts';

afterEach(() => void vi.unstubAllGlobals());

const keys = { p256dh: 'p', auth: 'a' };
const device = { endpoint: 'https://web.push.apple.com/a', toJSON: () => ({ keys }) };

function phone(permission: string, sub: typeof device | null) {
  const post = vi.fn(async () => ({}));
  const Notification = { permission };
  vi.stubGlobal('Notification', Notification);
  vi.stubGlobal('window', { PushManager: {}, Notification });
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) } });
  return { post, push: devicePush({ post, refused: (why) => why }) };
}

it('tells the server about this device at a start, so one it has lost comes back', async () => {
  const { post, push } = phone('granted', device);
  await push.renewPush();
  expect(post.mock.calls).toEqual([['/api/push/subscribe', { id: expect.any(String), endpoint: device.endpoint, keys }]]);
});

it('says nothing while notifications are off here', async () => {
  for (const [permission, sub] of [['granted', null], ['default', null], ['denied', device]] as const) {
    const { post, push } = phone(permission, sub);
    await push.renewPush();
    expect(post).not.toHaveBeenCalled();
  }
});
