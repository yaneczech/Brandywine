# Roadmap

Brandywine stays a full server application: large uploads, FFmpeg,
Ghostscript, custom fonts, PDFs and ZIP exports need long-running processes,
local working space and predictable performance. One production Docker stack
serves both self-hosted installs and any future managed hosting.

This roadmap lists what is planned, roughly in order. It changes as we learn —
open an issue to discuss an item or propose a new one.

## Already in place

- Public brand manual with a page tree, 36 content block types, chapter
  numbering, light/dark/toggle themes, brand fonts and card covers
- Drafts and releases: edits stay in a draft, an administrator publishes a
  release after checks, readers, exports and MCP see the same release, and
  earlier releases can be restored; the history keeps a summary of changes
- Manual audit (empty blocks, missing alt text, broken files, contrast,
  duplicate anchors) and a Markdown / `llms.txt` / MCP export for AI tools
- Colours, palettes, gradients, shades, contrast checks, W3C Design Tokens
  for colours and CSS/SCSS/JSON/GPL/ASE exports; typography with font files
  and text styles
- Typofix typography suggestions in the editor, a Typography rules block with
  the brand's own rules, and the same rules in the AI export
- Asset library with folders, tags, previews and background conversions;
  every job is tracked, retried and recovered after a restart, and the admin
  dashboard and `./brandywine doctor` say when the worker stops or jobs fail
- Uploads up to 200 MiB; SVGs are checked for scripts and every upload is
  served in a sandbox
- Roles (admin, editor, member); public, password, e-mail-allowlist and
  share-link access with expiry and revocation; magic links; rate limiting
  for sign-in, e-mailed links, the manual password and share links
- Edits to a block refuse to overwrite a newer version from another tab
- Searchable help in Czech and English
- Activity log for administrators with before/after values, sign-ins and a
  CSV export
- AI writes to the draft over MCP with personal access tokens (pages, blocks,
  colours, text styles); publishing stays with administrators
- Stack tests on a real installation for every pull request: acceptance
  scenarios, an update from the previous release and response times with
  10,000 files
- Extension points: block and module registries, compiled plugins, runtime
  plugins installed from a zip, events and signed webhooks
- Self-hosting: one-line installer, welcome wizard, versioned app and worker
  images with GitHub Releases, backup before every update, verified restore,
  optional automatic backups, Raspberry Pi guide

## Milestone A — Ready for a client pilot

- BullMQ 6 in the app and the worker together, checked by the stack tests
- Safer PDF handling and an optional virus scan for uploads
- Signed container images with a software bill of materials
- The rest of the acceptance run: K9 with real readers and the open parts of
  K1, K3 and K8 ([status](./review-2026-12-13/04-stav.md))

## Milestone B — A manual you can publish

- Scheduled publishing, preview links for reviewers without an account and a
  side-by-side comparison of two releases
- Per-language content for pages and blocks with fallbacks and a view of
  untranslated content
- Curation for gallery, carousel, icon, asset-gallery and download blocks
  (manual order, limits, renditions)
- Full-text search across pages, blocks and asset metadata
- Reusable blocks and section templates
- SEO: canonical URLs, sitemap, Open Graph images and descriptions per page
- PDF and offline export of the whole manual
- Device preview (desktop, tablet, phone) in the editor

## Milestone C — Asset management workflows

- Collections across folders and public collection pages
- Bulk operations (tag, move, status, ZIP, delete) with an error summary
- Asset versions with changelog, comparison and rollback
- Share links for assets, collections and folders with expiry, password and
  download limits
- Rich metadata (author, copyright, licence, expiry, dimensions, colour
  profile, IPTC/XMP/EXIF) and a lifecycle `draft / approved / deprecated`
- Duplicate review, saved filters, list/grid/masonry views, paging
- Background ZIP export with progress; rendition presets for web, social,
  print and Office
- S3-compatible storage

## Milestone D — Brand operations

- Team and resource permissions in the admin (the data model exists)
- Comments and mentions on pages, blocks and assets; approval workflow
- Notifications in the app and by e-mail; "what changed since your last visit"
- Content ownership, review reminders and a brand-system completeness score
- Versioned REST API with scoped tokens; webhook retries and delivery log
- W3C Design Tokens for typography and spacing, and a Figma / Tokens Studio sync
- SSO (OIDC, SAML) and SCIM for larger organisations

## Definition of done

A feature is done when it has permissions, validation, error states, tests,
a migration where needed, a mobile layout and translations — not when a table
or a control exists.
