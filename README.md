# Fermentation Log

A small self-hosted PWA for logging fermented chilli sauce batches from an iPhone. The spec is in [`SPEC.md`](SPEC.md).

It runs as one Docker container on Unraid and is reachable **only** through Tailscale Serve, on its own tailnet name, e.g. `https://ferment.<tailnet>.ts.net`.

## Local development

Requires Node 26 (`nvm use` picks it up from `.nvmrc`).

```sh
npm ci
npm run dev        # API on http://127.0.0.1:3000, acting as DEV_USER (default dev@example.com), data in ./data
npm run dev:web    # the app on http://localhost:5173, proxying /api and /media to the API
npm test
npm run typecheck
```

Open the Vite URL during development. `npm run build` puts the server in `dist/server` and the PWA in `dist/web`; the server then serves the app itself on port 3000.

The UI uses shadcn/ui components generated into `src/web/components/ui` (`npx shadcn@latest add <name>`). Their sizes are set for wet or gloved fingers (SPEC §8.1); keep that when adding components.

Colours, radii and fonts are tokens in `src/web/styles.css` (light and dark follow the phone; SPEC §15.12). Use the tokens, not raw colours, and keep one filled primary button per screen. Fonts are bundled from `@fontsource` in `src/web/fonts.ts`.

`DEV_USER=<login>` makes the server act as that user without Tailscale headers. The server refuses to start when `DEV_USER` is set together with `NODE_ENV=production`.

npm 11 runs only allow-listed install scripts (`allowScripts` in `package.json`). If `npm ci` warns about a new one, review it, then use `npm install-scripts approve <pkg>`.

## Shared code

`src/base/` holds what this app has in common with a sibling app: sign-in, notifications, the database's start and backups, the build of the image. It is a copy of a private repository, kept with `git subtree`, so building this app needs nothing else. Its [README](src/base/README.md) says what belongs there.

Fix shared code in `src/base/`, in a commit of its own, and send it up, so the sibling gets it too:

```sh
npm run base:check          # is anything not here yet, or not sent yet?
npm run base:pull           # get what the sibling changed
npm run base:push           # show what would be sent; add `-- --yes` to send it
```

## Deploying

Every push to `main` runs the tests on GitHub and publishes the image `ghcr.io/martinzilak/fermentation-log`, tagged `latest` and with the commit (`.github/workflows/image.yml`, about 3 minutes; the repo's **Actions** tab shows it). A failed test publishes nothing.

Then, on Unraid's **Docker** page: **Check for Updates**, and **apply update** next to `ferment-log`. Updates are manual on purpose: nothing goes live in the middle of a weighing session. Don't turn on automatic updates for it.

Unraid recreates the container from its template, which keeps the "Use Tailscale" hook and the settings. A plain `docker run` would lose them. The container is fine when it says **healthy**, which includes that the database can be written.

Until the switch to images is confirmed on the NAS, the old way still works too: set **Repository** back to `ferment-log:latest` and run the **ferment-log deploy** user script (`scripts/`).

**Never commit secrets or anything specific to your setup.** That covers `ALLOWED_LOGINS`, the real tailnet name and the VAPID keys: they go in the Unraid template's variables. Data stays in `/data` on the NAS.

## Unraid setup (first time)

1. **Tailnet DNS settings:** in the Tailscale admin console under **DNS**, enable **MagicDNS** and **HTTPS Certificates**. Without them, Serve can't get a certificate, and Unraid starts the container without Tailscale ("Enable MagicDNS and HTTPS on your Tailscale account"). Pick the tailnet name first if you want to change it, because the app's URL contains it. The certificates are publicly logged, so the tailnet name and the `ferment` hostname become public; the app itself stays reachable only from the tailnet.
2. **Copy the template:** in the web terminal (the `>_` icon), run this. On a NAS that already has the container, don't: it would replace your settings.
   ```sh
   curl -fL https://raw.githubusercontent.com/martinzilak/fermentation-log/main/deploy/unraid.xml -o /boot/config/plugins/dockerMan/templates-user/my-ferment-log.xml
   ```
3. **Create the container:** go to **Docker → Add Container**, choose `ferment-log` under **Template**, and fill in `ALLOWED_LOGINS` (e.g. `you@example.com,friend@example.com`). Check that **Use Tailscale** is on, with hostname `ferment`, **Serve** on port `3000` and the state directory `/data/.tailscale_state` (advanced view). Add **no port mappings**. Optional variables: `PUID` / `PGID` (default `99` / `100`, Unraid's nobody:users).
4. **Apply:** when the hook starts, it downloads Tailscale, so the first start needs outbound internet. The container log then shows a Tailscale login link. Open it and approve the device on your tailnet.

### Reminders (M6)

Reminders are Web Push notifications, so the server needs a VAPID key pair and outbound HTTPS to `*.push.apple.com`. Without the keys the app runs as before and Settings says reminders aren't set up.

1. **Generate the keys once:** run `npm run vapid` on your computer, or `docker exec ferment-log node dist/base/server/vapid.js` on the NAS. It prints three lines.
2. **Add them to the template:** edit the container and add the variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. Set all three or none. The subject is `mailto:` with your real address; Apple's push service wants a real contact there. Never commit the keys.
3. **Keep the keys:** new keys mean every phone has to enable reminders again.
4. **On the phone:** see [iPhone](#iphone).

### Rollback

1. Find the last good version's commit, the first 7 characters, under [Packages](https://github.com/martinzilak/fermentation-log/pkgs/container/fermentation-log) or in `git log`.
2. On Unraid's **Docker** page, click `ferment-log` → **Edit**, change **Repository** to `ghcr.io/martinzilak/fermentation-log:<commit>`, and **Apply**.
3. If the newer version had changed the database, the older one refuses to start, and the container's log names the backup to restore (see [Data, backups and restore](#data-backups-and-restore)). Builds that know only schema 8 start all the same, which is fine: 0009 only adds a column.
4. Once a fixed version is out, change **Repository** back to `:latest`, **Apply**, and then **apply update** as well: Unraid may still have the bad `latest`.

## Milestone 0 checks

Run these once after the first deploy and record the results below.

1. **Loads over Tailscale:** open `https://ferment.<tailnet>.ts.net` on the iPhone with Tailscale on. The page shows your name and login.
2. **Identity header:** `https://ferment.<tailnet>.ts.net/api/me` returns `{"login": …, "name": …}`.
3. **Serve reaches a loopback-bound server, and the peer is loopback:** checks 1 and 2 already prove this. The server binds to `127.0.0.1`, and it returns 403 for identity headers from any non-loopback peer, so a successful `/api/me` means Serve runs in the container's network namespace and connects over loopback. Rejected peers are logged as `403 non-loopback peer <addr>`.
4. **Not reachable from the LAN or the Docker bridge:** in the Unraid web terminal:
   ```sh
   ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' ferment-log)
   curl -m 5 "http://$ip:3000/healthz"     # expect: connection refused
   curl -m 5 http://tower:3000/healthz     # expect: connection refused (also try from another LAN machine)
   ```
5. **Record only:** with Tailscale switched off on the iPhone and VPN On Demand set for `*.ts.net`, does opening the Home Screen app bring Tailscale up?

**Results (2026-10-29, Unraid 7 "Use Tailscale" path; the Compose fallback was not needed):**

| Check | Result | Notes |
|---|---|---|
| 1 | Pass | Loads on the iPhone; installed to the Home Screen |
| 2 | Pass | `/api/me` returns the Serve login |
| 3 | Pass | Serve proxies to `http://localhost:3000` inside the container |
| 4 | Pass | Not reachable from the LAN or the Docker bridge IP |
| 5 | Yes | VPN On Demand brings Tailscale up when the app opens |
| `update_container` recreates from a local tag | Pass | `deploy-nas.sh` ends with "healthy" |

The first start's certificate request can outlast the Unraid hook's wait ("Can't generate certificates!"); Tailscale finishes it in the background, and the site works a minute or two later.

If check 3 or 4 fails, use the Compose fallback in SPEC §3.1 (a `tailscale/tailscale` sidecar with `network_mode: service:tailscale`) and document it here.

## iPhone

- Install the app from Safari: **Share → Add to Home Screen**.
- If it was added before the app had its icon (M0's hello page), remove it and add it again to get the icon and full-screen mode.
- In the Tailscale app, enable **VPN On Demand** with a rule that connects automatically for `*.ts.net` hostnames.
- **Reminders:** open the installed app (not Safari), go to **Settings → Reminders → Enable reminders** and allow notifications. Then tap **Send a test**; the notification should arrive within a few seconds, even with Tailscale off. With iOS 18.4 or later the phone shows reminders by itself, without starting the app. Each phone enables its own reminders; the list of reminders below it is shared. Each reminder is an action (photo, burp, pH check or your own text) on a ferment day (the start date is Day 1), once or every few days, from an hour. Burp reminders only reach batches whose container needs burping, which New batch asks. If iOS was asked once and you declined, allow notifications for the app in iOS Settings → Notifications.
- **Without the server** (Tailscale off, NAS down): the app still opens and shows the last data it had. Weighing, notes, pH, photos and the other batch entries are kept on the phone and sent once the server is back; the banner shows how many are waiting. Reference data (catalog, varieties, bottle types, settings, recipes) can only be changed while the server is reachable; a new lot can also be added while weighing offline. Keep the app installed and don't clear Safari's website data while entries are waiting, or they are lost.

## Troubleshooting

- **403 "no Tailscale identity":** first check whether the phone is a **tagged** device in the Tailscale admin console. Tailscale sends no identity headers for traffic from tagged devices.
- **403 "not in ALLOWED_LOGINS":** add the login shown in the message to `ALLOWED_LOGINS` and apply.
- **403 "Cross-site requests are not allowed":** the write came from a page with another address than the app's own.
- **403 "only reachable through Tailscale Serve":** the request didn't come from Serve. Someone probably added a port mapping or changed `BIND_HOST`. Remove it.
- **"Can't reach the server":** Tailscale is off on the device.
- **"Not saved: the server can't be reached" while weighing offline:** the phone is running a version from before the offline support. Open the app once while connected, then close it fully and reopen it. More shows when the running version was built.
- **"Syncing: N" doesn't go away:** the server keeps failing one queued entry with an error, and everything after it waits behind it. Check the container log for the failing request.
- **The container stops or restarts right away:** its log starts with "Refusing to start" and the reason: a missing variable, or a database from a newer version (see [Rollback](#rollback)).
- **"The test reminder couldn’t be sent":** the container log has a `Push to … failed` line with the push service's answer. A 403 or `BadJwtToken` means a wrong `VAPID_SUBJECT` or mismatched keys; no answer means the NAS can't reach `*.push.apple.com`.
- **Reminders arrive late, or all at once when the app is opened:** the phone hasn't registered since the update that fixed this. Open the app while connected, close it fully and open it again: the first start fetches the new version, the second runs it and registers the phone.
- **No reminders arrive, though the test works:** reminders go out only for batches that are fermenting and have a ferment date, from each reminder's hour until 22:00, each reminder once per batch and day. Anything already logged that day is left out, so a day with everything logged sends nothing, and burp reminders skip batches that burp themselves (set on the ferment step's edit screen).

## Importing batch files

Batch files are Markdown with YAML frontmatter (SPEC §10.1). `seed/` holds the four historical batches; the image includes it.

```sh
npm run import -- seed                # local, into ./data
npm run import -- --force seed/batch-002.md
```

On the NAS, in the Unraid web terminal:

```sh
docker exec -u 99:100 ferment-log node dist/server/cli/import.js seed
```

`-u 99:100` runs the import as the app's user, so the database files don't end up owned by root. A batch number that already exists is skipped; `--force` replaces it. `--author <login>` sets the author (default `import`). Each run snapshots the database to `backups/ferment-preimport-*.db` first (last 5 kept) and exits non-zero if any file failed.

## Data, backups and restore

Everything lives in `/data`, which is `/mnt/user/appdata/ferment-log/` on the host:

| Path | Contents |
|---|---|
| `ferment.db` | SQLite database (WAL mode) |
| `media/` | photos (and audio from voice notes, if any were recorded) |
| `exports/` | nightly export: `batch-NNN.md` per batch, `all.json` with every table, `media/` hard links |
| `backups/ferment-schema<number>-<date>.db` | `VACUUM INTO` snapshot taken before an update changes the database, named after the schema it holds (last 10 kept) |
| `backups/ferment-preimport-*.db` | snapshot taken before each import run (last 5 kept) |
| `backups/ferment-YYYYMMDD.db` | nightly snapshot (last 14 kept) |

Older versions took a `ferment-startup-*.db` snapshot on every start. Those stay, but no more are added: ten at most, a few MB in all.

The Appdata Backup plugin can copy `backups/`, which holds consistent files, unlike the live `ferment.db` with its WAL.

The nightly snapshot and export run at 03:00 in `TZ`, the snapshot first. If the container was down then, they run when it next starts. Each export replaces the previous one whole, and deleted batches are left out of it (the snapshots still have them). The app's More → Export screen downloads the same files as a zip and shows when the nightly job last ran; a batch's More screen downloads that batch's `.md`.

**Restore:**

1. Stop the container.
2. Move `ferment.db`, `ferment.db-wal` and `ferment.db-shm` out of the way.
3. Copy the chosen snapshot to `ferment.db`.
4. Start the container.

The plain files outlive the app: the batch files are readable as they are, and the import CLI can load them into a fresh database (`node dist/server/cli/import.js exports`). That brings back batches, steps, ingredients, varieties, lots and bottlings, but not the timeline events or photos, which only `all.json` and `media/` keep.
