import type * as v from 'valibot';
import type { Config } from '../base/server/config.ts';
import type { DB } from '../base/server/db.ts';
import { ApiError, formatIssues } from '../base/server/http.ts';
import type { PushSender } from '../base/server/push.ts';

export interface AppContext {
  config: Config;
  db: DB;
  mediaDir: string;
  now: () => Date;
  /** null when the VAPID keys aren't set. */
  push: PushSender | null;
}

/** Parses a value with a valibot safeParse result, or throws a 400 naming the field. */
export function check<T>(result: v.SafeParseResult<v.GenericSchema<unknown, T>>, field: string): T {
  if (result.success) return result.output;
  throw new ApiError(
    400,
    'Invalid request',
    formatIssues(result.issues).map((i) => ({ ...i, path: i.path ? `${field}.${i.path}` : field })),
  );
}
