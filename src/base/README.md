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

A pull makes two commits, one with extra lines at the end (`git-subtree-…`). Git needs them for the next pull, so leave them as they are, and don't rebase over them.

## Adding it to an app

1. `git subtree add --squash --prefix=src/base git@github.com:martinzilak/personal-pwa-base.git main`
2. In `package.json`: `"base:check": "bash src/base/scripts/base.sh check"`, and the same for `pull` and `push`.
3. TypeScript: leave `src/base/web` out of the server's `tsconfig.json`, and add it to the web one.
4. `src/web/public/push-sw.js`: a link to `../../base/web/push-sw.js`, and `importScripts: ['/push-sw.js']` in Workbox's settings.
5. Tables the app's migrations must make: `settings (key PRIMARY KEY, value)` and `push_subscriptions (id, endpoint UNIQUE, p256dh, auth, created_at, updated_at, author, origin)`.
6. Dockerfile: copy `src/base/deploy/entrypoint.sh` to a path of the app's own, and never change that path. Unraid's Tailscale hook takes over the entrypoint.
7. `.github/workflows/image.yml`: check out, then `uses: ./src/base/deploy/image` with the workflow's token. It needs `packages: write`, `npm run typecheck`, `npm test` and `.nvmrc`.
8. `deploy/unraid.xml`: a template of the app's own, without values for logins, keys or the tailnet's name. The image of a private repository is private too, so the NAS needs a login for it (`docker login ghcr.io`, with a token that has only `read:packages`). Unraid forgets that login at a restart, so keep a copy on its USB drive and restore it from `/boot/config/go`.
