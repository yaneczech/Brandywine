# Contributing to Brandywine

Thanks for helping. Bug reports, translations, documentation, new manual
blocks and admin modules are all welcome.

## Before you start

- **Bugs:** open an issue with steps to reproduce, what you expected and what
  happened. Security problems go to [SECURITY.md](SECURITY.md), not to issues.
- **Features:** open an issue first so we can agree on the shape before you
  write code. Small fixes can go straight to a pull request.
- Read [docs/architecture.md](docs/architecture.md) for how the code is
  organised and [DESIGN.md](DESIGN.md) for the UI rules.

## Set up

Requirements: Node 22 (`app/.nvmrc`), Docker with Compose v2.

```bash
# fork on GitHub first, then
git clone https://github.com/<your-account>/Brandywine.git
cd Brandywine
cp .env.example .env                       # set POSTGRES_PASSWORD and SESSION_SECRET

# PostgreSQL and Redis with published ports
docker compose -f docker-compose.yml -f compose.dev.yml up -d db redis

cd app
cp ../.env .env                            # plus DATABASE_URL and REDIS_URL, see .env.example
npm install
npm run db:migrate
npm run dev                                # http://localhost:5173
```

The first visit to `/admin` creates the first admin account. For media
processing run the worker too (see [docs/extending/worker.md](docs/extending/worker.md)).

The whole stack in containers, with hot reload for the app:

```bash
docker compose -f docker-compose.yml -f compose.dev.yml up --build
```

## Make a change

1. Branch from `main`: `git switch -c fix/short-description`.
2. Keep the change focused; unrelated clean-ups go in their own PR.
3. Follow the existing code: TypeScript, Svelte 5 runes, tabs, English code
   and comments. UI copy goes into `app/src/messages/*.json` in English and
   Czech (leave the Czech entry in English if you cannot translate it and say
   so in the PR).
4. Extending? Use the registries — [blocks](docs/extending/blocks.md),
   [modules](docs/extending/modules.md), [worker queues](docs/extending/worker.md).
5. Schema change? Edit `app/src/lib/db/schema/`, run `npm run db:generate`
   and commit the generated migration.
6. Add or update tests in `app/tests/unit/` for logic you change.

## Check before you push

```bash
cd app
npm run check     # types
npm run lint      # ESLint
npm test          # unit tests
npm run build     # production build
```

Changes to uploads, the worker, releases, access, migrations, backups or the
`./brandywine` CLI also need the stack tests. They run the whole installation
in throwaway containers (Docker and Node 22+; about two minutes plus the image
build) and never touch an existing one:

```bash
node tests/stack/run.mjs --build                 # all suites
node tests/stack/run.mjs --build acceptance      # or upgrade, performance
```

CI runs the same checks on every pull request. For UI changes also look at the
result in light and dark mode and at phone width, and include a screenshot in
the PR.

## Commits and pull requests

- Commit messages: a short imperative subject ("Add a pull-quote block"),
  then a body explaining why when it is not obvious.
- One logical change per commit; rebase on `main` before opening the PR.
- Fill in the pull request template. A maintainer reviews within a few days.

## README screenshots

The pictures in the README and on the website show Brandywine's own brand
manual. A script sets it up in a throwaway installation and takes them again
(Docker, macOS with Xcode command line tools, `npm ci` in `app/` and
`worker/`):

```bash
node scripts/demo/seed.mjs --build --shots
```

Without `--shots` the installation keeps running, which is handy for trying a
change on a real brand. The text of the manual is in `seed.mjs`; its logos and
artwork are in `scripts/demo/brandywine` and `art.mjs` there makes them.
`setup.webp` is taken by hand.

## Website

`site/` is the [website](https://yaneczech.github.io/Brandywine/): plain HTML
and CSS, English in `index.html` and Czech in `cs/index.html`; change both.
`site/build.sh` adds the logo, the README screenshots and the version from
`app/package.json`, and prints the folder to open with any static server. A push
to `main` publishes it.

## Releasing

For maintainers:

1. Move the entries under **Unreleased** in `CHANGELOG.md` to a new
   `## [x.y.z] - YYYY-MM-DD` section and add its link at the bottom.
2. Set `PREVIOUS` in `tests/stack/upgrade.mjs` to the release before this one,
   so updates from it stay tested.
3. Set `version` in `app/package.json` and `worker/package.json` (and their
   lock files) to `x.y.z`.
4. Merge, then tag the merge commit `vx.y.z` and push the tag.

The Release images workflow publishes the app and worker images
(`x.y.z`, `x.y`, `latest`) and then the GitHub Release with that changelog
section as its notes. The installer and `./brandywine update` follow the
latest release.

## License

Brandywine is licensed under the [Apache License 2.0](LICENSE). By
contributing you agree that your contributions are licensed under the same
terms.
