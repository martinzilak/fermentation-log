// What every route needs: errors as JSON, checked bodies, the health check.
import { sValidator } from '@hono/standard-validator';
import Database from 'better-sqlite3';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type * as v from 'valibot';
import type { AppEnv } from './auth.ts';
import { checkWritable, type DB } from './db.ts';

export interface Issue {
  path: string;
  message: string;
}

/** An error that becomes a JSON response with this status. */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly issues: Issue[] | undefined;

  constructor(status: ContentfulStatusCode, message: string, issues?: Issue[]) {
    super(message);
    this.status = status;
    this.issues = issues;
  }
}

type PathItem = PropertyKey | { key: unknown };

export function formatIssues(issues: readonly { message: string; path?: readonly PathItem[] | undefined }[]): Issue[] {
  return issues.map((i) => ({
    path: (i.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.'),
    message: i.message,
  }));
}

/** Validates the JSON body against a valibot schema. A check of ours says what is wrong in its own words; the library's (“Invalid type: …”) are only for the issues. */
export function jsonBody<S extends v.GenericSchema>(schema: S) {
  return sValidator('json', schema, (result, c) => {
    if (!result.success) return c.json({ error: result.error.find((i) => !i.message.startsWith('Invalid '))?.message ?? 'Something entered isn’t valid', issues: formatIssues(result.error) }, 400);
  });
}

/** When, by the server's clock, and who. */
export function meta(ctx: { now: () => Date }, c: Context<AppEnv>) {
  return { now: ctx.now().toISOString(), author: c.get('user').login };
}

/** SQLite constraint failures are client errors: a repeated id, an unknown reference, or a value a CHECK refuses. */
function constraintError(err: InstanceType<typeof Database.SqliteError>): ApiError | null {
  switch (err.code) {
    case 'SQLITE_CONSTRAINT_UNIQUE':
    case 'SQLITE_CONSTRAINT_PRIMARYKEY':
      return new ApiError(409, 'Conflicts with an existing record');
    case 'SQLITE_CONSTRAINT_FOREIGNKEY':
      return new ApiError(400, 'Refers to a record that does not exist');
    case 'SQLITE_CONSTRAINT_CHECK':
    case 'SQLITE_CONSTRAINT_NOTNULL':
      return new ApiError(400, 'Value not allowed');
    default:
      return null;
  }
}

/** For `app.onError`. */
export function answerError(err: Error, c: Context): Response {
  const apiError = err instanceof ApiError ? err : err instanceof Database.SqliteError ? constraintError(err) : null;
  if (apiError) return c.json({ error: apiError.message, ...(apiError.issues ? { issues: apiError.issues } : {}) }, apiError.status);
  console.error(`${c.req.method} ${c.req.path} failed:`, err);
  return c.json({ error: 'Something went wrong on the server' }, 500);
}

/** For `/healthz`, before the sign-in, as Docker asks without one. */
export const healthz = (db: DB) => (c: Context) => {
  try {
    checkWritable(db);
    return c.text('ok');
  } catch (err) {
    console.error('Health check failed:', (err as Error).message);
    return c.text('database not writable', 503);
  }
};
