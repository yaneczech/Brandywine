# Installing Brandywine

Brandywine runs on any server or computer with Docker. Installing takes one
command and a few questions; the rest happens in your browser.

## What you need

- A Linux server (Ubuntu, Debian, Fedora…), a Mac or a
  [Raspberry Pi 4 or 5](#raspberry-pi-and-other-small-servers), with
  **2 GB of memory** and **5 GB of free disk space** or more
- **Docker** with Compose v2 — the installer offers to install it on Linux
- For a public installation: a **domain name** (e.g. `brand.example.com`)
  whose DNS A record points to the server, and ports **80 and 443** open

Try it on your own computer first if you like — the installer has a
"this computer only" option that needs no domain.

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/yaneczech/Brandywine/main/install.sh | sh
```

This downloads the latest release into `~/brandywine` (`/opt/brandywine`
when run as root) and starts the installer, which:

1. **checks the computer** — Docker, memory, disk space;
2. **asks for the address** — a domain with automatic HTTPS, or this computer
   only. For a domain it checks the DNS record and that ports 80 and 443 are
   free; for a local install it picks free ports by itself;
3. **offers e-mail setup** (optional) — an SMTP server for sign-in links and
   password resets. Skip it and e-mails are written to the log instead;
4. **shows a summary** and asks before changing anything;
5. **starts Brandywine** — it downloads ready-made images (or builds from source
   when they are unavailable), creates the database and waits until
   everything answers.

It ends with the address to open. Secrets are generated for you and stored in
`.env`; you never need to edit it by hand.

Prefer to look before you run? Clone the repository and start the same
installer yourself:

```bash
git clone https://github.com/yaneczech/Brandywine.git
cd Brandywine
./brandywine install
```

### Finish in the browser

Open the address the installer printed (it ends in `/admin/setup`). First you
create the administrator account, then a short wizard asks for:

1. **Your brand** — name, main colour, logo and the manual's language;
2. **Access** — who may read the manual: anyone with the link, or everyone
   with a shared password;
3. **Content** — start with an **example manual** in your colours and
   language, or with an empty one.

You can skip the wizard and finish it later from the dashboard.

That's it: the manual is live at your address and the admin at `/admin`.

### Installing without questions

For scripts and provisioning tools, pass everything on the command line:

```bash
./brandywine install --domain brand.example.com --yes
./brandywine install --local --http-port 8080 --yes
```

| Option | |
| --- | --- |
| `--domain NAME` | Serve on NAME with automatic HTTPS |
| `--local` | Only on this computer (`http://localhost`) |
| `--http-port N` | Port for `--local` (default 80, else the first free of 8080, 8081, 8088) |
| `--reconfigure` | Answer the questions again; secrets and data are kept |
| `--build` | Build from source instead of downloading images |
| `--yes` | Take the defaults and ask nothing |

With the one-line installer, add options after `sh -s --`:

```bash
curl -fsSL https://raw.githubusercontent.com/yaneczech/Brandywine/main/install.sh | sh -s -- --domain brand.example.com
```

`BRANDYWINE_DIR` chooses the folder, `BRANDYWINE_REF` a release tag or branch.

## Everyday operations

Run these in the Brandywine folder:

| Command | |
| --- | --- |
| `./brandywine doctor` | Check the configuration, services, media worker, migrations and disk space |
| `./brandywine backup` | Back up the database, uploaded files and plugins into `backups/` |
| `./brandywine restore backups/<date>` | Check, then restore a backup (a safety backup is made first) |
| `./brandywine update` | Back up, then update to the newest release |
| `./brandywine start` / `stop` / `restart` | Control the services |
| `./brandywine logs` | Follow the logs |
| `./brandywine uninstall` | Stop and remove the containers; your data stays |
| `./brandywine uninstall --purge` | Remove everything, including the data (a final backup is made) |

Keep copies of `backups/` somewhere other than the server.

### Backups and restore

A backup folder contains `database.dump` (PostgreSQL custom format),
`uploads.tar.gz`, `plugins.tar.gz`, `manifest.txt` and `SHA256SUMS`. The
checksums are written with `sha256sum`, or `shasum -a 256` where that is the
tool available (macOS, BSD); without either, the backup has no `SHA256SUMS`
and a warning says so. The manifest names the Brandywine version, the number
of database migrations and the app and worker images; to undo an update
completely, set `BRANDYWINE_VERSION` in `.env` to that version before restoring.

`./brandywine restore` checks the backup **before** it makes the safety
backup, stops any service or changes any data:

- `database.dump` and `uploads.tar.gz` exist and are not empty;
- `SHA256SUMS` lists exactly the archives in the folder — `database.dump`,
  `uploads.tar.gz` and, if present, `plugins.tar.gz` — each once, and every
  hash matches. An unknown, duplicate, missing or malformed entry, or a
  mismatching hash, stops the restore;
- `database.dump` can be read to the end by `pg_restore --file=/dev/null` in
  the running database container (catalogue and data, without connecting to
  a database), and the archives are complete gzip-compressed tar files.

If any check fails, the restore stops with "Nothing was changed." Checking a
backup with `SHA256SUMS` needs `sha256sum` or `shasum` on the server.

The database is then loaded into a second database next to the live one, so
the server briefly needs free space for both. Only when that succeeded does
the restore stop the app and swap the two; if loading fails, Brandywine keeps
running with its current data. The result is exactly the state of the backup:
releases published later are gone, and a backup of an older version gets the
missing migrations when the app starts.

Backups from older versions are still accepted, with a warning:

- **No `SHA256SUMS`** — the files cannot be checked for tampering or damage,
  only that they are readable. Compare them with your off-server copy first.
- **No `plugins.tar.gz`** (made before runtime plugins existed) — the runtime
  plugins installed now are kept as they are.

Add `--yes` to skip the `RESTORE` confirmation; the checks always run.

### Automatic backups

Brandywine can back itself up on a schedule. It is off by default; when on,
a small extra container (`backup`, the same `postgres:16-alpine` image as the
database) runs [`scripts/auto-backup.sh`](../scripts/auto-backup.sh). It needs
no cron job on the host and no access to Docker itself: it reaches the
database over the internal network and reads uploads and plugins read-only.

**Turn on** — in the Brandywine folder:

```bash
mkdir -m 700 -p backups/automatic
printf 'COMPOSE_PROFILES=backup\nBACKUP_UID=%s\nBACKUP_GID=%s\n' "$(id -u)" "$(id -g)" >> .env
docker compose up -d backup
```

The first backup starts right away. `BACKUP_UID`/`BACKUP_GID` make you the
owner of the snapshots, so you can restore them without `sudo`; without them
the files belong to root. Create the folder before starting the service, or
Docker creates it owned by root and a non-root service cannot write to it.

| Setting in `.env` | Default | |
| --- | --- | --- |
| `BACKUP_INTERVAL_HOURS` | `24` | Hours between backups |
| `BACKUP_RETENTION_DAYS` | `14` | Days a snapshot is kept |
| `BACKUP_PATH` | `./backups/automatic` | Folder for the snapshots (e.g. another disk); keep it apart from `backups/` |
| `BACKUP_UID`, `BACKUP_GID` | `0` | Owner of the snapshot files |

After changing a setting, run `docker compose up -d backup` again.

**How it works**

- Each snapshot is a folder `auto-<UTC time>` with the same files as
  `./brandywine backup` — `database.dump`, `uploads.tar.gz`,
  `plugins.tar.gz`, `manifest.txt` (marked `source=automatic`) and
  `SHA256SUMS` — readable only by its owner.
- Before anything is written, it checks that the app has set up the database
  (at least one applied migration in `drizzle.__drizzle_migrations`). Right
  after `docker compose up` the service waits up to 10 minutes for that. If
  the database cannot be reached, has no migrations yet, or the count cannot
  be read, the attempt fails at once: nothing is dumped, no snapshot appears,
  no old snapshot is removed, the reason is logged and shown by
  `./brandywine doctor`, and the attempt is retried like any other failure.
- The database, the uploads and the plugins are read one after another, not
  as one atomic snapshot. A change made while a backup runs (e.g. an upload
  added after the database was dumped) may be in one part but not another.
- It is written in the hidden `.auto-backup/` folder and appears under its
  final name only after every file has been checked the way
  `./brandywine restore` checks it. An interrupted or failed backup never
  shows up as a snapshot; its leftovers are removed on the next run.
- Restarting the service does not make an extra backup: it backs up only when
  the newest snapshot is older than the interval. After a failure it waits an
  hour before trying again.
- Old snapshots are removed only after a new backup succeeded, only if the
  service made them, and never the newest one. Manual, pre-update and
  pre-restore backups are never touched.
- `./brandywine doctor` shows the last success and failure. The container is
  reported unhealthy when the newest snapshot is older than two intervals;
  `docker compose logs backup` tells why.

Automatic backups stay on the server. Copying the snapshots off the server
(another machine or storage provider) is strongly recommended — a backup on
the same disk or server does not survive losing it.

**Restore** a snapshot like any other backup:

```bash
./brandywine restore backups/automatic/auto-20261213T020000Z
```

The automatic backups are paused for the whole restore, so they cannot back
up a half-restored state or remove the snapshot being restored. They start
again when the restore finishes, or when it stops before changing anything.
If it fails part-way they stay paused; restore again, or start them with
`docker compose up -d backup` once the data is in order.

**Turn off**:

```bash
docker compose --profile backup rm --stop --force backup
```

Then remove the `COMPOSE_PROFILES=backup` line from `.env` (other profiles
in it stay). The snapshots already made are kept; delete
`backups/automatic` yourself if you no longer need them.

## Changing settings later

- **Address or e-mail** — `./brandywine install --reconfigure`
- **Brand, colours, access, languages** — in the admin, under Brand and Settings
- **Anything else** — `.env` (see [`.env.example`](../.env.example) for every
  option), then `./brandywine restart`

### Upload size

A single uploaded file may be up to **200 MiB**. Three limits work together,
and each leaves room for the multipart form around the file:

- the app checks each file against 200 MiB;
- the Node server accepts request bodies up to `BODY_SIZE_LIMIT=201M`
  (201 MiB). The Docker image sets this; without it the server stops at
  512 KiB and larger uploads fail;
- Caddy accepts request bodies up to `max_size 210MB` (`Caddyfile`).

When you run the built app directly instead of in Docker, set the limit
yourself, along with your other settings (`DATABASE_URL`, `SESSION_SECRET`, …):

```bash
BODY_SIZE_LIMIT=201M ORIGIN=https://brand.example.com node build
```

If another proxy, such as nginx, sits in front of Brandywine, allow at least
the same size there (nginx: `client_max_body_size 210m;`).

### Activity log

Admin → Activity (administrators only) lists every change made in the admin
or through an AI token — who, when, and each changed field before and after —
together with sign-ins, failed sign-in attempts, password resets, releases and
rollbacks. Filter by person, area, source and date, and download the view as
CSV. Passwords, tokens and secrets are never written to the log; failed
sign-ins keep the address and the e-mail that was typed.

Entries older than `AUDIT_RETENTION_DAYS` (365 by default; `0` keeps them for
ever) are removed once a day. The log is part of every backup.

## Raspberry Pi and other small servers

Brandywine runs on a **Raspberry Pi 4 or 5**: the ready-made images are built
for 64-bit ARM as well as for regular PCs, so the installer works as is.

### What to use

- **Raspberry Pi 5 with 8 GB** of memory is the comfortable choice; a Pi 4 or
  Pi 5 with 4 GB is enough for a manual that a few people edit now and then.
  Media processing (video above all) is what takes the time, not page views.
- **64-bit Raspberry Pi OS Lite** (or Ubuntu Server for ARM). The 32-bit system
  cannot run the images.
- **An SSD instead of the SD card** — over USB 3, or NVMe on a Pi 5. The
  database writes all the time, and SD cards wear out and slow down. Boot the
  whole system from the SSD rather than only keeping Docker's data there.
- **A cable connection and the official power supply.** Under-powered Pis
  slow down and corrupt disks.

### Settings for light use

[`compose.small.yml`](../compose.small.yml) tunes Brandywine for a small
machine that is used now and then: it keeps PostgreSQL's memory modest,
lets page views win over thumbnail and video processing, writes less to the
disk and caps Docker's logs, which otherwise grow without limit. To turn it
on, add this line to `.env` in the Brandywine folder:

```bash
COMPOSE_FILE=docker-compose.yml:compose.small.yml
```

and apply it with `./brandywine start` (a `restart` does not pick up new
settings). It needs Docker 25 or newer, which the installer's Docker already
is. It suits any small server, not only a Pi.

Also worth doing on the Pi itself:

- **Leave swap on** (Raspberry Pi OS has it by default) so a large video
  conversion slows down instead of being stopped for lack of memory.
- **Let updates install themselves**: `sudo apt install unattended-upgrades`.
- **Copy `backups/` off the Pi**, e.g. to a NAS or cloud storage. An SSD or SD
  card can fail without warning.

### Reaching it from the internet

The Pi usually sits behind a home router. The simplest set-up, with automatic
HTTPS, is:

1. **Check that your connection has a public IPv4 address.** Compare the WAN
   address shown in your router with what a site such as
   [ifconfig.me](https://ifconfig.me) shows. If they differ, your provider
   uses CGNAT and ports cannot be opened; ask them for a public address (often
   free or cheap), or use a tunnel instead (see below).
2. **Give the Pi a fixed address on your network** — a DHCP reservation in
   the router.
3. **Forward ports 80 and 443** in the router to the Pi's address. Both are
   needed: port 80 for obtaining the HTTPS certificate, 443 for visitors.
4. **Point the domain to your public address** with a DNS A record, e.g.
   `brand.example.com`. If your provider changes the address from time to
   time, use dynamic DNS: many DNS providers and routers can update the record
   automatically.
5. **Install** with `./brandywine install --domain brand.example.com`.
   Caddy gets a Let's Encrypt certificate by itself and renews it.

If the domain does not open from inside your home network but works from
mobile data, your router does not support "NAT loopback"; it does not affect
anyone else.

**Before you open it to the internet**, read
[Running Brandywine safely on a public address](hardening.md): above all,
put the Pi in its own network so it cannot reach the office network.

**Tunnels** such as Cloudflare Tunnel need no open ports and work behind
CGNAT, but the installer does not set them up yet. Note that Cloudflare's free
plan limits uploads to 100 MB per file, while Brandywine accepts files up to 200 MiB.

## Troubleshooting

**"Port 80 is already in use"** — another web server (nginx, Apache) runs on
the server. Stop it, or put Brandywine behind it and install with
`--local --http-port 8080`, forwarding your domain to that port.

**The HTTPS certificate does not appear** — check that the domain's A record
points to this server and that ports 80 and 443 are reachable from the
internet (firewall, cloud security group). Brandywine retries on its own.

**"Docker is installed but not running"** — start Docker Desktop, or run
`sudo systemctl start docker`. On Linux, either use `sudo` or add your user to
the `docker` group and log in again.

**"Too many attempts. Try again in … min."** — sign-in, password reset,
magic links, the manual password and share links are rate limited per
visitor. Wait the time shown; counters live in Redis and reset on their own.

**Previews or conversions do not appear** — the admin dashboard says when
media processing has stopped, jobs have waited longer than 15 minutes or
some failed in the last 24 hours. The worker reports to Redis every 30
seconds; `./brandywine doctor` shows when it last did and how many jobs wait
or failed. `docker compose logs worker` shows why, and
`docker compose restart worker` starts it again. Originals stay available the
whole time, and failed previews can be retried in Admin → Assets.

**Something else** — `./brandywine doctor` names the failing part and
`./brandywine logs` shows why. Open an
[issue](https://github.com/yaneczech/Brandywine/issues) with the output if you
are stuck.
