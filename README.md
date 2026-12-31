# Personal PWA base

The parts my self-hosted apps have in common. Each app is one container (Hono, better-sqlite3, React with Vite, Web Push) on an Unraid server, reached only through Tailscale Serve, from a phone.

This is a plain repository, copied into each app as `src/base/` with `git subtree`. An app builds and tests it as its own code, so nothing else needs access to this repository. It has no `package.json`; its tests run in the apps.

**Everything here is public**, the commit messages too: at least one app with a copy is a public repository.

## What is here

| Folder | What |
|---|---|
| `server/` | sign-in (`auth`), cross-site writes (`origin`), environment (`config`), database, migrations and snapshots (`db`, `backup`, `startup`), errors and health check (`http`), notifications (`push`, `push-routes`, `vapid`), the clock (`scheduler`), the built web app (`web`) |
| `web/` | notifications on the phone (`push`, `push-sw.js`, `tapped`), double taps (`press`), pinching a photo (`zoom`), keeping the screen on (`wakelock`), request errors (`errors`) |
| `deploy/` | the container's `entrypoint.sh`, and `image/`, the GitHub action that tests an app and publishes its image |
| `scripts/base.sh` | what the npm scripts below run |

Screens, styles, texts and rules belong in the app. What differs between apps is passed in: its name, texts, migrations and paths. Keep this small, and add something only once two apps have it.

## Changing something

Make the change in `src/base/` of the app you are in, in a commit of its own: a commit that also touches the app takes its message along.

```sh
npm run base:check          # is anything not here yet, or not sent yet?
npm run base:pull           # get what others changed
npm run base:push           # show what would be sent
npm run base:push -- --yes  # send it
```

A pull or a push leaves two commits in the app, one with extra lines at the end (`git-subtree-…`). Git needs them for the next pull, so leave them as they are, and don't rebase over them.

## Starting a new app

From nothing to a container on the NAS. There is no generator on purpose: with an app this rare, a script would be out of date each time it is needed. The [fermentation log](https://github.com/martinzilak/fermentation-log) is the example to copy from.

**Choose the names first.** They are hard to change later.

| Name | Used for |
|---|---|
| `<name>` | the GitHub repository, so also the image `ghcr.io/martinzilak/<name>`; the container and its folder in `appdata` |
| `<host>` | the address, `https://<host>.<tailnet>.ts.net`. It becomes public in certificate logs. |
| `<db>` | the database, `<db>.db`, and its backups |
| `<Title>` | the app's name on the phone |

### 1. The repository

1. `git init -b main`, then copy these from the fermentation log, and commit:

   | File | Change |
   |---|---|
   | `.nvmrc`, `.gitignore`, `.dockerignore`, `tsconfig*.json`, `vitest.config.ts`, `.github/workflows/image.yml` | nothing |
   | `package.json`, `package-lock.json` | the name; run `npm install` after removing what you don't need |
   | `vite.config.ts` | the manifest's names and colours, the `/media/` parts |
   | `Dockerfile` | the entrypoint's name (twice), the `seed` line, `TZ` |
   | `deploy/unraid.xml` | the names, the texts, the icon, the folder. Never values for logins, keys or the tailnet's name. |
   | `src/web/public/*.png` | your own icons |

2. Add this folder: `git subtree add --squash --prefix=src/base git@github.com:martinzilak/personal-pwa-base.git main`
3. Link the notifications' worker: `ln -s ../../base/web/push-sw.js src/web/public/push-sw.js`
4. `migrations/0001_….sql` must make two tables: `settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`, and `push_subscriptions` with `id` (primary key), `endpoint` (unique), `p256dh`, `auth`, `created_at`, `updated_at`, `author` and `origin`, all `TEXT NOT NULL` except `origin`, which may be null.
5. `src/server/app.ts`:

   ```ts
   import { getConnInfo } from '@hono/node-server/conninfo';
   import { Hono } from 'hono';
   import { tailscaleAuth, type AppEnv, type PeerResolver } from '../base/server/auth.ts';
   import type { Config } from '../base/server/config.ts';
   import type { DB } from '../base/server/db.ts';
   import { answerError, healthz } from '../base/server/http.ts';
   import { sameOriginWrites } from '../base/server/origin.ts';
   import { pushRoutes } from '../base/server/push-routes.ts';
   import type { PushSender } from '../base/server/push.ts';
   import { webRoutes } from '../base/server/web.ts';

   export interface AppContext {
     config: Config;
     db: DB;
     push: PushSender | null;
     now: () => Date;
   }

   const servePeer: PeerResolver = (c) => getConnInfo(c).remote.address;

   export function createApp(ctx: AppContext, webDir: string, getPeer = servePeer) {
     const app = new Hono<AppEnv>();
     // The order matters: Docker asks for the health check without a login; everything after needs one.
     app.get('/healthz', healthz(ctx.db));
     app.use('*', tailscaleAuth(ctx.config, getPeer));
     app.use('*', sameOriginWrites());
     app.get('/api/me', (c) => c.json(c.get('user')));
     app.route('/api', pushRoutes(ctx, { title: '<Title>', body: 'Notifications work on this device.' }));
     // The app's own routes go here.
     app.route('/', webRoutes(webDir, ['/api/']));
     app.onError(answerError);
     return app;
   }
   ```

6. `src/server/index.ts`:

   ```ts
   import { fileURLToPath } from 'node:url';
   import { serve } from '@hono/node-server';
   import { loadConfig } from '../base/server/config.ts';
   import { readMigrations } from '../base/server/db.ts';
   import { webPushSender } from '../base/server/push.ts';
   import { prepareDb } from '../base/server/startup.ts';
   import { createApp } from './app.ts';

   // The same from src/server (tsx) and dist/server (built).
   const at = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

   const config = loadConfig();
   const now = () => new Date();
   const db = prepareDb('<db>', config.dataDir, now(), readMigrations(at('migrations')));
   const push = config.vapid ? webPushSender(config.vapid) : null;
   const app = createApp({ config, db, push, now }, at('dist/web'));
   const server = serve({ fetch: app.fetch, port: config.port, hostname: config.bindHost }, (info) => console.log(`Listening on ${info.address}:${info.port}`));

   const stop = () => server.close(() => (db.close(), process.exit(0)));
   process.on('SIGTERM', stop);
   process.on('SIGINT', stop);
   ```

7. `src/web/index.html` and `src/web/main.tsx`: the app itself. Call `openTapped` at the start, and `devicePush` where notifications are turned on.
8. **Backups:** nothing makes them every night by itself. Copy the fermentation log's `src/server/nightly.ts`, which uses `snapshot`. Before a migration there is always one.
9. **A test** that a request without a login gets 403 everywhere but on `/healthz`. The fermentation log's `src/server/app.test.ts` has one.
10. Write in the app's own instructions that shared code is fixed here, and how it is sent.

Then `npm run typecheck`, `npm test` and `npm run build` must pass; this folder's tests run along.

### 2. GitHub

1. Create the repository and push `main`. The **Actions** tab shows the build, a few minutes.
2. The image is as private as the repository. Check that after the first build: `docker pull` without a login must fail for a private one.

Never change the entrypoint's path in the `Dockerfile` afterwards: Unraid's Tailscale hook takes it over when the container is created.

### 3. Unraid

1. **Only for a private image, once for the NAS:** make a classic token with only `read:packages`, and run `docker login ghcr.io -u martinzilak` in the web terminal. Unraid forgets the login at a restart, so keep a copy on the USB drive and restore it from `/boot/config/go`:
   ```sh
   mkdir -p /boot/config/docker-login && cp /root/.docker/config.json /boot/config/docker-login/config.json
   grep -q docker-login /boot/config/go || printf '\n# Login for private images\ninstall -D -m 600 /boot/config/docker-login/config.json /root/.docker/config.json\n' >> /boot/config/go
   ```
   The copy holds the token in readable form, so the USB drive must not be shared (**Main → Flash → SMB Security Settings → Export: No**) or backed up online. One token reads the images of every app. With a new one, repeat this without the last line.
2. Save `deploy/unraid.xml` on the NAS as `/boot/config/plugins/dockerMan/templates-user/my-<name>.xml`.
3. If the app sends notifications: `npm run vapid` on the computer prints the keys. Each app has its own.
4. **Docker → Add Container**, choose the template, and fill in `ALLOWED_LOGINS`, `TZ` and the keys. **Use Tailscale** is on, with `<host>`, **Serve** on port `3000` and the state directory `/data/.tailscale_state`. **No port mappings.**
5. **Apply**, then open the login link in the container's log and approve the device on the tailnet.
6. Add `appdata/<name>` to Unraid's **Appdata Backup**.

### 4. Check

1. The container says **healthy**.
2. `https://<host>.<tailnet>.ts.net/api/me` shows your login.
3. In the web terminal, this must say "connection refused":
   ```sh
   curl -m 5 "http://$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' <name>):3000/healthz"
   ```
4. On the iPhone: **Share → Add to Home Screen** in Safari, open it from there, turn notifications on and send a test.
5. Push a small change, then **Check for Updates** and **apply update** in Unraid.
