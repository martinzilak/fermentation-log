// Cross-site writes (SPEC §4). Tailscale Serve adds the owner's identity to
// every request from their devices, including one a hostile web page makes from
// their browser. Browsers send Origin on every cross-site write, so a write
// from any other origin is refused, and a body must be JSON, which a plain
// cross-site form can't send. No CORS headers are ever sent.
import type { MiddlewareHandler } from 'hono';

const READS = new Set(['GET', 'HEAD']);

export interface OriginOptions {
  /** Paths that take any content type because they need a bearer token as well. */
  anyBody?: ReadonlySet<string>;
  /** The one other type a path takes, if it does. A cross-site form can send multipart too, so for uploads the check of Origin is all there is. */
  typeFor?: (path: string) => string | null;
}

function sameHost(origin: string, requestUrl: string): boolean {
  try {
    // Serve ends TLS, so the scheme differs here; the host is what identifies the app.
    return new URL(origin).host === new URL(requestUrl).host;
  } catch {
    return false; // "null" and anything malformed
  }
}

export function sameOriginWrites({ anyBody, typeFor }: OriginOptions = {}): MiddlewareHandler {
  return async (c, next) => {
    if (READS.has(c.req.method)) return next();

    const origin = c.req.header('Origin');
    if (origin !== undefined && !sameHost(origin, c.req.url)) {
      console.warn(`403 cross-site ${c.req.method} ${c.req.path}`);
      return c.json({ error: 'Cross-site requests are not allowed' }, 403);
    }

    const hasBody = Number(c.req.header('Content-Length') ?? 0) > 0 || c.req.header('Transfer-Encoding') !== undefined;
    const type = c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase();
    const wanted = typeFor?.(c.req.path) ?? 'application/json';
    if (hasBody && type !== wanted && !anyBody?.has(c.req.path)) {
      return c.json({ error: `Send ${wanted}` }, 415);
    }
    return next();
  };
}
