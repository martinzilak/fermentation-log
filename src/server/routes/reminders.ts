// The reminder rules (SPEC §9, §15.11): one list, shared by every device and
// replaced as a whole.
import { Hono } from 'hono';
import { ReminderRules } from '../../shared/schemas.ts';
import type { AppEnv } from '../../base/server/auth.ts';
import { jsonBody, meta } from '../../base/server/http.ts';
import type { AppContext } from '../http.ts';
import { reminderRules } from '../nudges.ts';

export function reminderRoutes(ctx: AppContext) {
  const { db } = ctx;
  const r = new Hono<AppEnv>();

  r.get('/reminders', (c) => c.json(reminderRules(db)));

  r.put('/reminders', jsonBody(ReminderRules), (c) => {
    const rules = c.req.valid('json');
    const audit = meta(ctx, c);
    const created = new Map(
      (db.prepare('SELECT id, created_at FROM reminder_rules').all() as { id: string; created_at: string }[]).map((r) => [r.id, r.created_at]),
    );
    const insert = db.prepare(
      `INSERT INTO reminder_rules (id, position, action, text, first_day, every_days, hour, created_at, updated_at, author)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    db.transaction(() => {
      db.prepare('DELETE FROM reminder_rules').run();
      rules.forEach((r, i) => {
        const text = r.action === 'custom' ? (r.text ?? null) : null;
        insert.run(r.id, i, r.action, text, r.first_day, r.every_days, r.hour, created.get(r.id) ?? audit.now, audit.now, audit.author);
      });
    })();
    return c.json(reminderRules(db));
  });

  return r;
}
