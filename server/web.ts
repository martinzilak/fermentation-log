// Serves the built PWA (dist/web) with an SPA fallback, so client routes like
// /settings load the app shell. Hashed assets are immutable; everything else is
// revalidated so a deploy reaches the phone on the next load.
import fs from 'node:fs/promises';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type { AppEnv } from './auth.ts';

const IMMUTABLE = 'private, max-age=31536000, immutable';

/** `notPages`: where the server's own answers are, so what is missing there is a 404 and not the app. */
export function webRoutes(webDir: string, notPages = ['/api/']) {
  const r = new Hono<AppEnv>();

  const files = serveStatic({ root: webDir });
  r.use('*', async (c, next) => {
    // A file it found comes back as a Response; otherwise it has called next().
    const res = await files(c, next);
    if (!(res instanceof Response)) return;
    res.headers.set('Cache-Control', c.req.path.startsWith('/assets/') ? IMMUTABLE : 'no-cache');
    return res;
  });

  // A missing asset stays a 404. Client routes have no file extension, though one
  // may end in a number, as in /rule/T1.2.
  r.get('*', async (c, next) => {
    if (notPages.some((p) => c.req.path.startsWith(p)) || /\.[a-z]\w*$/i.test(c.req.path)) return next();
    const html = await fs.readFile(path.join(webDir, 'index.html'), 'utf8');
    c.header('Cache-Control', 'no-cache');
    return c.html(html);
  });

  return r;
}
