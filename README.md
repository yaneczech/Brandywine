<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-white.svg" />
    <img src="./docs/assets/logo.svg" alt="Brandywine" width="36" />
  </picture>
</p>

<h1 align="center">Brandywine</h1>

<p align="center">
  <strong>The self-hosted brand manual your team will actually open.</strong><br />
  Logos, colours, type, files and rules in one living manual — for people, exports and AI tools alike.
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a>
  ·
  <a href="#what-you-get"><strong>Features</strong></a>
  ·
  <a href="#extending"><strong>Extending</strong></a>
  ·
  <a href="./docs/README.md"><strong>Docs</strong></a>
  ·
  <a href="./CONTRIBUTING.md"><strong>Contributing</strong></a>
</p>

<p align="center">
  <a href="https://github.com/yaneczech/Brandywine/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/yaneczech/Brandywine?color=92234A" /></a>
  <a href="https://github.com/yaneczech/Brandywine/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/yaneczech/Brandywine/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="License" src="https://img.shields.io/badge/license-Apache%202.0-92234A" />
  <img alt="Self-hosted" src="https://img.shields.io/badge/self--hosted-Docker-111111" />
  <img alt="Built with SvelteKit" src="https://img.shields.io/badge/SvelteKit-TypeScript-ff3e00" />
</p>

<p align="center">
  <img src="./docs/assets/screenshots/manual-landing.webp" alt="The landing page of the Glyfontix brand manual made with Brandywine, with chapter cards for logo, colours, typography, voice and tone, product images and downloads" width="900" />
</p>

<p align="center">
  <sub>The pictures show the brand manual of <a href="https://github.com/yaneczech/Glyfontix">Glyfontix</a>, a free font manager for macOS.</sub>
</p>

---

## Brand guidelines, without the PDF

Brand rules usually live in a static PDF, a forgotten Figma page and a folder
called `final-final-v7`. Brandywine replaces all three with one place you host
yourself:

- **A manual readers enjoy** — fast, searchable, readable on a phone, in your
  brand's colours and fonts.
- **An editor that respects your time** — pages from ready-made blocks, a check
  before you publish, and releases you can roll back.
- **Data, not screenshots** — colour values, tokens, type styles and original
  files that designers, developers and AI assistants can copy and download.

## What you get

### A living brand manual

<p align="center">
  <img src="./docs/assets/screenshots/manual-logo.webp" alt="Logo page with clear space shown on a light and a dark background, minimum size and usage note" width="900" />
</p>

- Pages in a tree, built from **36 block types**: rich text, images and
  galleries, before/after, hotspots, colours, contrast checker, typography,
  logo specification and downloads, do & don't, grids, charts, tables, embeds
  and more
- Your look: accent colour, light or dark theme (or the reader's choice),
  typography presets, brand fonts for headings and text, corner radius
- Chapter numbering, table of contents, search (<kbd>⌘</kbd> <kbd>K</kbd>),
  card covers generated from the content
- Czech and English interface; the manual language is set per brand

<p align="center">
  <img src="./docs/assets/screenshots/manual-phone.webp" alt="The same manual on a phone" width="260" />
</p>

### Colours designers can trust

<p align="center">
  <img src="./docs/assets/screenshots/manual-colors.webp" alt="Colour page with palettes, HEX, RGB, HSL and CMYK values and WCAG contrast against white and black" width="900" />
</p>

- Palettes with HEX, RGB, HSL and CMYK, Pantone and RAL references, shades
  and gradients
- WCAG contrast against white and black on every swatch, plus a contrast
  checker block for any pair
- One click copies a value; exports to CSS, SCSS, JSON, GIMP palette (`.gpl`)
  and Adobe Swatch Exchange (`.ase`), and a `tokens.json` endpoint for code

### Typography with the details

<p align="center">
  <img src="./docs/assets/screenshots/manual-typography.webp" alt="Typography page with a large specimen of the brand's heading typeface" width="900" />
</p>

- Font families with uploaded files, weights, glyph browser and OpenType
  feature previews
- Text styles for light and dark backgrounds, with allowed text colours and
  their contrast
- **Typofix**: typographic suggestions in the editor — spaces, dashes,
  quotation marks, units — with language-specific rules, and a Typography
  rules block that shows readers the Typofix rules next to the brand's own

### Edit, check, publish, roll back

<table>
  <tr>
    <td width="50%"><img src="./docs/assets/screenshots/admin-editor.webp" alt="Page editor with an open Do and Don't block and its settings panel" /></td>
    <td width="50%"><img src="./docs/assets/screenshots/admin-releases.webp" alt="Releases screen with draft changes, checks before publishing and the publish button" /></td>
  </tr>
</table>

- Edits stay in a **draft** until an administrator publishes a **release**;
  readers, exports and AI tools all see the same release
- Preview the draft, review the changes, publish with a note, and roll back
  to an earlier release
- A manual check finds empty blocks, missing alt text, broken files and
  unreadable colour combinations; publishing stops on real errors
- Two editors in the same block do not overwrite each other: the second save
  is refused instead
- Searchable help in Czech and English, linked from the editor

### Assets in order

<p align="center">
  <img src="./docs/assets/screenshots/admin-assets.webp" alt="Asset library with folders, tags, type filters and previews of fonts and icons" width="900" />
</p>

- Upload, preview, search, tag, rename, move and download files in nested
  folders
- A background worker makes previews and conversions for images, SVG, PDF
  and video; every job is tracked, retried and recovered after a restart

### Sharing and access

- Public manual, a shared password, an allowlist of e-mail addresses or
  domains, or **share links** with an expiry that you can revoke at any time
- Roles for administrators, editors and members

### Made for AI tools too

- An **MCP server** (`/api/mcp`) with `list_pages`, `get_page`, `search`,
  `get_colors`, `get_typography` and `get_full_manual`
- **Let AI fill the manual**: with a personal token from Admin → AI access,
  Claude, Cursor and other MCP clients can add and edit pages, blocks,
  colours and text styles — always in the draft, never published or deleted
- The whole manual as Markdown, plus `llms.txt`, so ChatGPT, Claude, Cursor
  and others follow your brand rules
- AI tools see the same access rules and the same release as readers

## Built for

- **Design studios** handing a brand over to a client — one address with the
  latest approved version
- **In-house brand teams** publishing guidelines for the whole company
- **Marketing teams** distributing approved logos, images and templates
- **Product teams** aligning designers and developers on tokens and type

## Why Brandywine

|                      | Static brand PDF  | Generic DAM             | **Brandywine**                              |
| -------------------- | ----------------- | ----------------------- | ------------------------------------------- |
| Keeping it current   | Re-export, resend | Files only              | Edit, check, publish — or roll back         |
| Brand rules          | Pictures of rules | Little design context   | Colours, type, logos and usage as data      |
| Files                | Linked elsewhere  | Yes                     | Next to the rule that explains them         |
| Developers and AI    | Copy from a PDF   | Rarely                  | Tokens, exports, Markdown, MCP              |
| Ownership            | Yours             | Often closed SaaS       | Self-hosted, Apache 2.0                     |

## Quick start

On a Linux server, a Mac or a Raspberry Pi with Docker:

```bash
curl -fsSL https://raw.githubusercontent.com/yaneczech/Brandywine/main/install.sh | sh
```

The installer checks the computer, asks whether Brandywine runs on a domain
(with automatic HTTPS) or only locally, optionally sets up e-mail and starts
the latest release. Open the printed address and a short wizard creates your
account, sets the brand name, colour, logo and language, and can fill the
manual with an example in your colours.

<p align="center">
  <img src="./docs/assets/screenshots/setup.webp" alt="Brandywine first-run screen for creating the administrator account" width="720" />
</p>

Day-to-day operations are one command each:

```bash
./brandywine backup     # database, files and plugins, with checksums
./brandywine restore    # from a backup
./brandywine update     # to the latest release
./brandywine doctor     # what is wrong, and where
./brandywine logs       # what the services say
```

Automatic backups, small servers and the Raspberry Pi, non-interactive
installs and troubleshooting are in the [installation guide](./docs/INSTALL.md).
For an installation on an office network, read the
[security guide](./docs/hardening.md).

## Development

```bash
docker compose -f docker-compose.yml -f compose.dev.yml up -d db redis
cd app
npm install
npm run db:migrate
npm run dev
```

The [contributing guide](./CONTRIBUTING.md) covers the full setup, checks and
pull requests; [docs/architecture.md](./docs/architecture.md) explains how the
code is organised.

## Extending

Brandywine is built from registries, so most extensions are new folders rather
than edits to existing code:

- **Manual blocks** — a folder in `app/src/lib/blocks/` with a definition, a
  public view and an editor. [Guide](./docs/extending/blocks.md)
- **Admin modules** — a sidebar entry and access rule in
  `app/src/lib/modules/` plus pages in `app/src/routes/admin/`.
  [Guide](./docs/extending/modules.md)
- **Worker queues** — background media processing.
  [Guide](./docs/extending/worker.md)
- **Languages** — translations for the admin and the public manual.
  [Guide](./docs/extending/languages.md)
- **Plugins** — blocks, admin sections, API routes and event handlers in the
  installation's `plugins/` folder; **webhooks** signed with HMAC-SHA256
  notify other services of changes. [Guide](./docs/extending/plugins.md)
- **Runtime plugins** — a zip uploaded in Admin → Plugins that works at once,
  without a rebuild. [Guide](./docs/extending/runtime-plugins.md)

```mermaid
flowchart LR
  A[Admin] --> R[Releases]
  R --> B[Brand manual]
  R --> E[Markdown, tokens, MCP]
  A --> C[Asset library]
  W[Worker] --> C
  C --> B
  A --> G[Plugins and webhooks]
  G --> H[Your tools and services]
```

## Stack

- **Application**: SvelteKit, Svelte 5, TypeScript
- **Database**: PostgreSQL 16, Drizzle ORM
- **Queue**: Redis, BullMQ
- **Media worker**: Sharp, FFmpeg, Ghostscript
- **Internationalisation**: Paraglide.js, Czech and English included
- **Quality**: svelte-check, ESLint, Vitest, Playwright; CI on every pull
  request, including a backup and restore check
- **Deployment**: Docker Compose and Caddy with automatic HTTPS; ready-made
  images on GitHub Container Registry

## Project status

Brandywine is in active development and has not reached 1.0 yet. It runs one
brand per installation and migrates its database automatically on update; the
HTTP API and the plugin contract may still change between releases, so back up
before updating. See the [roadmap](./docs/ROADMAP.md) for what comes next and
the [changelog](./CHANGELOG.md) for what changed.

## Contributing

Contributions are welcome — read the [contributing guide](./CONTRIBUTING.md)
and the [code of conduct](./CODE_OF_CONDUCT.md). Report security issues as
described in [SECURITY.md](./SECURITY.md).

## License

Brandywine is open-source under the [Apache License 2.0](./LICENSE). See
[NOTICE](./NOTICE) for attribution.

The bundled [Typofix rule data (v2.0.0)](https://github.com/Typofix-org/typofix-data)
is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Typofix is the work of an international team led by Filip Blažek and Radek Sidun
as part of the [European Typographic Proofreader project at UMPRUM](https://www.umprum.cz/en/web/about-umprum/science-and-research/research-projects/european-typographic-proofreader).
Brandywine bundles the source data unchanged, interprets the ECMAScript rules,
and applies the manual’s rule selection and exceptions. See the
[bundled license](./app/src/lib/server/typofix/data/LICENSE). Typofix also
checks text outside Brandywine, as a
[Word add-in, an InDesign plugin and a web app](https://typofix.org/download/).

---

<p align="center">
  <strong>Build the brand manual people actually want to use.</strong>
</p>
