// Reminders on this device (SPEC §9).
import { devicePush } from '../../base/web/push.ts';
import { api } from './api.ts';
import { t } from './i18n.ts';

export type { PushState } from '../../base/web/push.ts';
export const { pushState, renewPush, enablePush, disablePush, testPush } = devicePush({
  post: api.post,
  refused: (error) => t('reminders.subscribeFailed', { error }),
});
