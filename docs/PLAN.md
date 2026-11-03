# Plan Review and Phased Build

This reviews *Open Social Platform on AT Protocol — Project Plan* and turns it into
buildable phases. The original plan is good: priorities are explicit, the hurdles
section is honest, and it already calls for a narrow MVP. The notes below are the
places where the plan contradicts itself or underestimates something.

## Review

### 1. The MVP doesn't match the stated priorities
Priorities rank **ownership → consolidated feed → AI editing**, but the Phase 1 list
leads with "profile website, posts, photo galleries". Galleries need custom lexicons,
media storage and an AppView (Jetstream indexing) — the most expensive part of the
stack — while the feed reader needs none of that.

**Recommendation:** the consolidated feed *is* the MVP's defining feature (this also
answers the first open question). Ship: login → add sources → tag → unified feed in
three layouts → mute → OPML. Profile site and themes come second in Phase 1;
galleries move to the end of Phase 1 or to Phase 2.

### 2. Feed data isn't owned by the user
Subscriptions, tags and mute rules live in the instance's Postgres. That contradicts
principle #1: switching instances loses your feed setup. But putting them in the PDS
makes them **public** (repos are public), which leaks reading habits.

**Recommendation:** Postgres is the working store; portability comes from OPML +
a JSON export of tags/rules in Phase 1. Later, offer an *opt-in* "sync my setup to my
PDS" using `<ns>.feed.subscription` records, with a clear "this is public" label.

### 3. Self-hosting needs a public HTTPS domain
AT Protocol OAuth requires a confidential client with `client-metadata.json` served
over HTTPS on a real domain (loopback clients work only for local dev). That's a hard
dependency for the "instance in 15 minutes" metric.

**Recommendation:** the Docker Compose bundle includes Caddy for automatic TLS, and
the docs say up front that you need a domain. Local dev uses the loopback client.

### 4. Jetstream and an AppView aren't needed for the MVP
Reading AT Protocol accounts and feeds works through the public Bluesky AppView
(`getAuthorFeed`, `getFeed`). Our own indexer is only needed once custom records
(galleries, pages) have to be *discoverable by others*. Defer it; keep the protocol
access behind one module (hurdle #10).

### 5. Fetch each RSS feed once per instance
Many users will subscribe to the same Substack. Model a shared `feeds` table (one row
per URL, fetched once with ETag/Last-Modified) and per-user `subscriptions` pointing
at it. This keeps costs and outbound traffic flat as users grow.

### 6. The lexicon namespace needs a domain you control
NSIDs are reverse-DNS (`com.example.gallery`). Pick and register the domain before
publishing any records — renaming lexicons later breaks every existing record. The
code currently uses the placeholder `app.rhyza.*`.

### 7. Smaller notes
- **Stories:** call them "expiring on this instance", never "disappearing" (hurdle #2).
- **Newsletter inbox:** inbound email brings spam and abuse handling; Phase 2 is right.
- **Mastodon via RSS:** works today (`https://instance/@user.rss`); no extra work.
- **Metrics:** add a user-facing one, e.g. "weekly active readers who've added ≥3
  non-Bluesky sources" — it measures whether the consolidated feed is working.
- **License:** GPL-3.0-or-later. Note the GPL's obligations trigger on
  *distribution*; someone running a modified fork as a hosted service without
  distributing it isn't required to share changes (that's the gap AGPL closes).

## Stack decisions made

| Decision | Choice | Why |
| --- | --- | --- |
| Web framework | Next.js (App Router) | React carries over to Expo later |
| Database | Postgres via Drizzle ORM; embedded PGlite when `DATABASE_URL` is unset | zero-setup dev, same SQL in prod |
| Sessions | Encrypted cookie (iron-session) holding the DID; OAuth tokens in Postgres | tokens never reach the browser |
| RSS | `rss-parser` in a worker process | same image as web, different command |
| Layout | npm workspaces: `apps/web`, `packages/lexicons` | small, easy to fork |

## Phases

**Phase 0 — Foundations (this commit)**
- [x] Repo scaffold, Postgres schema, migrations
- [x] AT Protocol OAuth login (loopback client in dev, confidential client in prod)
- [x] Draft lexicons: gallery, story, reel, page, theme, feed subscription
- [ ] AI-to-draft pipeline limited to theme tokens (spike)
- [x] License: GPL-3.0-or-later
- [ ] Governance (lexicon changes, template gallery)

**Phase 1a — Consolidated feed (the MVP)**
- [x] Sources: RSS/Atom (Substack, YouTube, Mastodon, news) and Bluesky accounts
- [x] Shared feed fetching with conditional requests; background worker
- [x] User tags on sources; tag views
- [x] Layouts: timeline, grid, magazine
- [x] Content filters: contains / does not contain on any field, title, text,
      author or category; optional case sensitivity; scoped to all, a tag, or a source
- [x] Item categories (RSS/Atom `<category>`, Bluesky hashtags)
- [x] Source search: bundled directory of verified feeds + feeds followed on the
      instance + Bluesky account typeahead
- [x] OPML import/export
- [x] Data export (instance JSON + repo CAR from the PDS)
- [~] Docker Compose with Caddy TLS — written, not yet run (no Docker on the dev machine)
- [ ] Rule-based tagging (by keyword / content type) — reuse the filter matcher
- [ ] Filter options: whole-word match, regex (with a timeout), "matches any of" lists
- [ ] Directory: browse by category; pull in larger public lists; community submissions
- [ ] Bluesky home timeline and custom feed generators as sources
- [ ] Full-text reading view (needs an HTML sanitizer; items are plain-text summaries today)
- [ ] Image proxy, so feed images don't reveal readers' IPs to every source

**Phase 1b — Personal site and themes** (first steps of the page builder below)
- [ ] Section renderer + public site at `/@handle`
- [ ] Theme tokens with draft → preview → publish and version history
- [ ] Form-based section editing (sidebar), before inline editing
- [ ] Fly.io/Railway deploy templates
- [ ] Photo galleries (custom lexicon, S3/MinIO media)

**Phase 2 — Rich media and privacy**: stories, reels + video pipeline, audience and
threadgate controls with honest "public vs restricted" labels, newsletter inbox,
saved views, template gallery, admin dashboard and moderation.

**Phase 3 — Ecosystem**: AI editing (safe mode first, then sandboxed components),
feed builder UI, plugins, Jetstream AppView, ActivityPub via Fedify.

## Long-term: page builder

Goal: a site builder in the spirit of Google Sites — pick a template, add
sections from a library, click on text to edit it in place, change the theme,
publish. It's the same machinery the AI editor needs later, so it's worth
designing once.

### Principles

1. **Structured content, never raw HTML.** A page is a list of *sections*;
   each section is a known type with typed fields. No user HTML/JS, so pages
   are safe to render on any instance and to show other visitors (hurdle #3).
2. **One renderer.** The same React components render the editor canvas, the
   preview and the public site. Editing is the live page plus edit affordances,
   not a separate form.
3. **Drafts are private, published is public.** Autosaving drafts and history
   live in the instance database. *Publish* writes records to the user's PDS.
   Drafts must never touch the repo: it's public.
4. **Templates are data.** A template is a page (or a set of pages) plus theme
   tokens, published as a record anyone can install.

### Pieces

| Piece | Approach |
| --- | --- |
| Section library | Built-ins first: hero, text, image + text, gallery, links, columns, feed (a tag's latest items), embed (allow-listed: YouTube, Bluesky post, map), contact. Each = schema + component + default content + thumbnail. |
| Inline text editing | ProseMirror-based editor (TipTap) limited to a small mark set (bold, italic, link, headings, lists). Stored as structured rich text, not HTML/Markdown. Replace `markdownBlock` in `app.rhyza.page` with this format before anything is published. |
| Layout editing | Add/reorder/duplicate/delete sections (dnd-kit); per-section settings panel (alignment, background, spacing, variant). Columns are a section type, not free positioning: keeps pages responsive. |
| Theme | The existing token set (colors, fonts, radius, width) edited in a side panel with live preview. |
| Drafts and history | `site_drafts` table: JSON document per page + revision rows. Undo/redo in the client; "restore version" from history. |
| Publish | Validate against the lexicon, then write `app.rhyza.page` / `app.rhyza.theme` records. Instances render `/@handle` from the published records, so the site works on any instance. |
| Templates gallery | `app.rhyza.template` records (sections + theme + preview image), browsable and installable. |
| AI (Phase 3) | The model outputs a change set against the same section schema (e.g. "set theme.fontBody", "insert section after X"). It lands as a draft revision like any manual edit. |

### Order of work

1. Section schema + renderer + `/@handle` public page (read-only, from records).
2. Sidebar editing of sections and theme, with drafts, history and publish.
3. Inline text editing and drag-to-reorder on the live canvas.
4. Template library and sharing.
5. Custom domains per user site (Caddy on-demand TLS).
