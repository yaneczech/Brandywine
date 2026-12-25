# Changelog

Notable changes to Brandywine. The project follows
[Semantic Versioning](https://semver.org/) from 1.0; until then minor
releases may include breaking changes, listed under **Changed**.

## Unreleased

### Added

- The website shows the current version next to the link to the latest release

## [0.3.1] - 2026-12-25

Update with `./brandywine update`. The database does not change. Recommended
for everyone on 0.3.0: a block opened from the manual check could open empty,
and saving it then erased its content.

### Added

- A website in English and Czech (`site/`), published with GitHub Pages

### Changed

- The manual menu marks the current page with a small triangle in the text
  colour instead of a rule in the brand colour
- The README shows Brandywine's own brand manual; `scripts/demo` no longer needs
  the checkout of another project

### Fixed

- The Naming block shows the text saved in its editor; until now readers, the
  content audit and the Markdown export saw only text from older versions
- The chart block accepts values such as `80%` or `42,5`, leaves out lines
  without a number and draws the radar only from three values up
- A block opened from the manual check shows its saved content; list editors
  used to open empty, and saving then erased the block
- The page editor, Brand settings and Settings ask before unsaved changes are
  lost, and the page editor marks a block with unsaved changes
- Tables are edited cell by cell, so a value may contain a comma. Rows can be
  added, moved and removed, and cells pasted from a spreadsheet
- The grid block draws the values its editor shows, and a web grid is no longer
  turned upright
- The contrast checker accepts a typed HEX code, and contrast is rounded down,
  so 4.49 never passes as 4.5
- Cards choose images from the asset library, and the manual check reports a
  missing one. Items of list blocks can be moved up and down
- Markdown exports include text style descriptions, colour ratio labels,
  before and after labels and card images. Empty code blocks are left out
- Logo specification shows the sizes the brand really set, instead of offering
  default values that readers never saw
- The gallery offers columns and captions; options without any effect are gone
  (gallery autoplay, Masonry in the asset gallery)
- Copy buttons work on installations without HTTPS and no longer report
  success when copying fails
- Dashboard shows the real version. Form fields in Activity, AI access,
  Releases and the typography rules match the rest of the admin
- The release page links to the manual check for problems that do not block
  publishing

## [0.3.0] - 2026-12-25

Update with `./brandywine update`: it backs up first and also brings the new
`docker-compose.yml` and `brandywine` script. If you pull the images by hand
instead, take both files from this release too. The database changes on the
first start (migrations 0037 to 0039), so going back to 0.2.1 means restoring
the backup made before the update.

Uploaded font files that the published manual uses can now be downloaded by
everyone who may read the manual. Check that the licences of your fonts allow
use on the web.

### Added

- "Load more" in the asset library and the file picker, and search that also
  finds formats such as JPG or MOV
- Backup manifests record the Brandywine version and the worker image next to
  the app image
- The README shows the brand manual of Glyfontix; `scripts/demo` sets it up
  and takes the screenshots
- Stack tests (`tests/stack`): the acceptance scenarios, an update from the
  previous release and response times with 10,000 files, on a real installation
- Activity log for administrators (Admin → Activity): every change through
  the admin or an AI token with the person, time and field-by-field before
  and after values, plus sign-ins and failed attempts, password resets,
  releases and rollbacks; filters by person, area, source and date and a CSV
  export. Passwords, tokens and secrets are never stored. Entries are kept
  `AUDIT_RETENTION_DAYS` days, 365 by default (migration 0039)
- AI can fill the manual: with a personal access token from Admin → AI
  access, the MCP server adds tools to create and edit pages, blocks,
  palettes, colours and text styles. Changes go to the draft under the
  token owner's name; nothing can be deleted, published or configured with
  a token, and tokens expire and can be revoked (migration 0038)
- Media processing health: the worker reports to Redis every 30 seconds; the
  admin dashboard warns when it stopped, when jobs have waited longer than
  15 minutes or failed in the last 24 hours (`GET /api/diagnostics/media`
  for admins and editors), and `./brandywine doctor` checks the same

### Changed

- One Typography rules block shows readers the Typofix rules and, below
  them, the brand's own rules; the earlier Typographic rules block is no
  longer offered for new content, existing ones keep working
- The Typography button in text editors appears only when Typofix has rules
  for the manual language
- When several Typofix rule sets match the manual language (Czech: academic
  and traditional), the first is used until another is chosen in Typography
- Localization no longer shows the manual conventions (quotes, dashes,
  separators, date format): nothing used them; Typofix covers typography
- New installations start with the raspberry wine brand colour (`#92234A`)
  instead of the earlier brown; existing brands keep their colour
  (migration 0037)
- `./brandywine restore` loads the backup into a second database and swaps the
  two only when that succeeded; until then Brandywine keeps running

### Fixed

- Restoring a backup failed half-way, leaving Brandywine stopped, when a
  release had been published after the backup or the backup came from an older
  version
- Uploading a file waited without end while Redis was unavailable; the upload
  now finishes and its preview follows when Redis is back
- The asset library only showed, searched and filtered the 200 newest files,
  and the file picker the 100 newest
- "Other" in the file picker listed all files
- Readers did not get the brand's uploaded fonts (403) and saw the manual in
  the default typeface; fonts the manual uses are now served, others stay
  private
- Uploaded fonts now show in the Typography and Font usage blocks, variable
  fonts with all their weights, and without the interface font's stylistic
  sets, which switched some fonts to small capitals
- The first colour palette could not be created while there was none
- SVG logos without a width and height were missing from the clear-space block
  and cut the brand name in the header short
- The arrow of dropdowns no longer sits on the edge of the field
- Colour and corner radius fields in Brand Settings have names for screen
  readers

## [0.2.1] - 2026-12-14

Update with `./brandywine update`, which also brings the new
`docker-compose.yml`. If you pull the images by hand instead, add
`ADDRESS_HEADER: X-Forwarded-For` and `XFF_DEPTH: "1"` to the app service
first; without them every visitor shares one rate limit.

### Added

- Rate limiting for sign-in, password reset, magic links, the manual password
  and share links, with counters in Redis and an in-process fallback;
  `RATE_LIMIT=off` turns it off for local testing

### Changed

- The default logo and favicon use the raspberry wine of the Brandywine
  identity instead of the earlier brown

### Fixed

- Behind Caddy the app saw every visitor with the same address;
  `docker-compose.yml` now reads the client address from `X-Forwarded-For`

## [0.2.0] - 2026-12-14

Brandywine is pre-1.0. Back up with `./brandywine backup` before updating;
the update runs migrations 0033 to 0036.

### Added

- Versioned brand manual releases with draft previews, history and rollback
- Typofix checks for formatted text, a reader-facing typesetting block, and
  language-specific rules in Markdown and MCP
- Searchable Czech and English help with links from the editor and settings
- Read-only MCP tools for colors, typography, pages and full-manual export
- Raspberry Pi guide in `docs/INSTALL.md` and `compose.small.yml`, optional
  settings for small servers with light use (modest PostgreSQL memory, media
  processing yields to page views, capped Docker logs, fewer disk writes)
- Security guide for public installations in an office network
  (`docs/hardening.md`): network isolation, SSH, firewall, updates, admin
  limited to the office, backups
- Optional automatic backups (`COMPOSE_PROFILES=backup`): a scheduled,
  verified snapshot in the `./brandywine backup` format with retention,
  a freshness healthcheck and status in `./brandywine doctor`; paused
  during `./brandywine restore`
- Media processing that survives restarts: every preview and conversion is
  tracked in the database with its state, retried, and re-queued if Redis
  loses it; previews missing from earlier versions are generated again
- Edits to a manual block name the version they started from; a conflicting
  edit from another tab is refused instead of overwriting it

### Changed

- ioredis 6 and current minor versions of the app and worker dependencies

### Fixed

- Editing blocks on a phone

## [0.1.0] - 2026-09-27

First public release.

### Added

- One-line installer (`install.sh`) and an interactive `./brandywine install`
  wizard: checks the machine, asks for a domain or local use, checks DNS and
  ports, optionally sets up e-mail, generates secrets and starts everything
- Welcome wizard after the first account: brand name, colour, logo, manual
  language, access and an optional example manual in the brand's colours
- Ready-made app and worker images published to GitHub Container Registry on
  every release; installs fall back to building from source
- `./brandywine uninstall [--purge]`; `update` follows releases; `doctor`
  checks migrations against the installed version
- Plugins: compiled plugins in the installation's `plugins/` folder, and
  runtime plugins uploaded as a zip in Admin → Plugins that work without a
  rebuild (blocks with generated editors, admin pages, API routes, event
  handlers, key-value storage)
- Events for content changes and outgoing webhooks signed with HMAC-SHA256
  (Admin → Settings → Webhooks)
- Block, admin-module and worker-queue registries: a new block, section or
  queue is a new folder or entry
- Brand fonts for manual headings and body text
- Card image independent of the page hero
- Subpages shown before or after the page content, with chapter numbers in
  reading order
- Manual typography presets and landing-page layouts
- Documentation: architecture, extension guides, contributing guide, security
  policy, code of conduct; CI for types, lint, tests and build

### Changed

- One shade scale for brand colours everywhere; the brand colour itself is
  step 500. Exported colour tokens no longer have a 50 step and other steps
  change value
- Icons use Material Symbols weight 400
- All interface copy, including sign-in and password-reset e-mails, comes
  from the translation catalogue

### Removed

- The unused legacy `manual_sections` table and `section_type` enum
  (migration 0031)
- The NOTICE requirement to display "Powered by Brandywine", which the
  Apache License 2.0 does not allow to add; the in-app attribution link
  stays an option in Admin → Brand

### Fixed

- The page editor's "View" link opened a missing page
- Colours of different palettes appeared in a different order on each load
- Image fields could show a "broken image" placeholder left over from another
  block
- Development servers leaked database connections on hot reload
- The worker's path guard used a different default upload folder than the
  rest of the worker

[0.3.1]: https://github.com/yaneczech/Brandywine/releases/tag/v0.3.1
[0.3.0]: https://github.com/yaneczech/Brandywine/releases/tag/v0.3.0
[0.2.1]: https://github.com/yaneczech/Brandywine/releases/tag/v0.2.1
[0.2.0]: https://github.com/yaneczech/Brandywine/releases/tag/v0.2.0
[0.1.0]: https://github.com/yaneczech/Brandywine/releases/tag/v0.1.0
