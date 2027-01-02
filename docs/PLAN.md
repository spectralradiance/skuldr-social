# Skuldr Social: Plan and Phased Build

Skuldr Social is one of the three Norn apps. **Skuldr is where you publish
and talk with people.** Urdr Reader is where you read, and Verdandi Writer is where you
write. Skuldr hands off to them instead of copying them. See *The Norn Apps: Feature
Boundaries* (Nov 12, 2026) for the split.

This started as a review of *Open Social Platform on AT Protocol — Project Plan*. It was
updated on Nov 13, 2026 to match the feature boundaries: the consolidated feed reader,
which was the MVP, moves to Urdr Reader.

## Direction (Jan 1, 2027)

**Skuldr is a personal tool for one person.** It's the private admin for websites that already
exist, and the place to talk with people about what's on them. It isn't a service other people
sign up for.

- **The app is installed, not hosted.** Drafts and sign-in tokens stay on the computer.
- **The websites stay separate.** Hand-built React pages are never touched. Skuldr adds the
  everyday pages (essays, galleries, announcements), shown in the site's own design.
- **More than one site.** Each has its own settings and, if wanted, its own account. Nothing
  published to one site mentions another.
- **The website builder is a long-term goal**, not part of the next phases. See *Long-term:
  page builder*.

Where older parts of this plan assume a shared, hosted instance, this section wins.

## Scope

| Skuldr owns | Hands off to |
| --- | --- |
| Identity and sign-in (AT Protocol OAuth) | Urdr may reuse it to sync |
| Posting, replies, quotes, likes, follows | |
| Bluesky accounts as *people* you follow, with threads; tags and filters for them | |
| ActivityPub (Mastodon) bridge | |
| Publishing pages and galleries to your own websites, and their visit counts | Verdandi sends finished drafts in |
| A share URL that starts a post with text prefilled | Called by Urdr and Verdandi |
| Data export (repo .car, JSON) | |
| | **Urdr:** RSS, Substack, news and YouTube feeds; OPML; tags and filter rules on feeds; full-text reading; newsletters |
| | **Valkyrie:** contacts, meetings and everything else that's private about people |
| | **Verdandi:** long-form writing, AI drafting and analysis |

Rule of thumb: if it means *other people* in public, it's here. What's private about them is Valkyrie's. If it means *staying in a long
piece of text*, it's Urdr's or Verdandi's.

## Review

### 1. The MVP is publishing and people, not the feed
The first version of this plan made the consolidated feed the MVP. With reading moved to
Urdr, the MVP is: sign in → follow people → read their posts and threads → post, reply
and quote → publish a page to your own website. Galleries and visit counts follow.

The feed engine built in Phase 1a is not wasted: it moves to Urdr, along with the SSRF-safe
fetch layer, which Skuldr keeps using for link previews (see *Shared packages*).

### 2. Feed setup ownership moves with the feed
Subscriptions, tags and mute rules were the instance's Postgres data, and the plan was an
opt-in `<ns>.feed.subscription` record to carry them between instances. That record is a
feed-source record (RSS URL, Bluesky account or feed generator), so it now belongs to
Urdr. It stays in the shared lexicons package, still opt-in and still labelled public.

### 3. Sign-in needs a public file, not a hosted app
AT Protocol OAuth needs `client-metadata.json` at a public HTTPS address, because that address
is the app's ID. It can be a static file on `skuldr.app` while the app runs on the computer as
a *public client*. An earlier version of this plan said a hosted, confidential client was
required; that's only so for a web app that keeps a secret key on its server.

The tradeoff: sign-ins for public clients expire sooner, so you sign in again more often. Check
the current limits before building. The loopback client stays for local dev.

The Docker and Caddy setup still works for anyone who wants to host it, but isn't a goal.

### 4. Jetstream and an AppView aren't needed for the MVP
Reading accounts, threads and the home timeline, and writing posts, all work through the
user's PDS and the public Bluesky AppView. Our own indexer is only needed once custom
records (galleries, pages) have to be *discoverable by others*. Defer it; keep the
protocol access behind one module (hurdle #10).

### 5. The lexicon namespace needs a domain you control
NSIDs are reverse-DNS (`com.example.gallery`). Pick and register the domain before
publishing any records — renaming lexicons later breaks every existing record. The
code used the placeholder `app.rhyza.*`; since Nov 13 it uses `app.skuldr.*`, from `skuldr.app`. The lexicons are now a shared package,
`@norn-apps/atproto-lexicons` in norns-kit, because Verdandi's publish action and Urdr's
opt-in sync write the same record types.

### 6. Smaller notes
- **Stories:** call them "expiring on this instance", never "disappearing" (hurdle #2).
- **Newsletter inbox:** reading newsletters is Urdr's job. If it's built, it's built
  there; it's no longer on this roadmap.
- **Mastodon:** profiles can be followed as RSS feeds in Urdr. Whether they stay there
  or become people you follow here (through ActivityPub) is an open question.
- **License:** GPL-3.0-or-later. Note the GPL's obligations trigger on
  *distribution*; someone running a modified fork as a hosted service without
  distributing it isn't required to share changes (that's the gap AGPL closes).

## Stack decisions made

| Decision | Choice | Why |
| --- | --- | --- |
| Web framework | React Router 8 framework mode on Vite (moving from Next.js) | Same router and build as Urdr; builds a single-page app for the desktop and mobile shells. Framework mode was chosen to server-render `/@handle` pages, so check it's still wanted before the move |
| UI | Tailwind v4, Radix, Lucide, from the shared Norn kit | Same look as Urdr and Verdandi |
| Database | Embedded PGlite via Drizzle ORM; Postgres still works if `DATABASE_URL` is set | Nothing to set up, and the data stays on the computer |
| Sessions | Encrypted cookie (iron-session) holding the DID; OAuth tokens in Postgres | tokens never reach the browser |
| Desktop and mobile | Electron app that runs Skuldr itself, like the other Norn apps; Capacitor for Android later | One desktop toolchain across all three Norn apps |
| Layout | npm workspace `apps/web`; lexicons from `@norn-apps/atproto-lexicons` | small, easy to fork |

## Phases

**Phase 0 — Foundations**
- [x] Repo scaffold, Postgres schema, migrations
- [x] AT Protocol OAuth login (loopback client in dev, confidential client in prod)
- [x] Draft lexicons: gallery, story, reel, page, theme, feed subscription
- [x] License: GPL-3.0-or-later
- [x] Register the lexicon domain (`skuldr.app`) and move `app.rhyza.*` to `app.skuldr.*` before any records are published
- [ ] Governance (lexicon changes, template gallery)

**Built here, now in Urdr Reader** (was Phase 1a, "Consolidated feed")

Urdr took over everything to do with RSS, and it's gone from here since Dec 31. What works on
people's posts stayed: tags, filters, layouts and the background worker.
- [x] Sources: RSS/Atom (Substack, YouTube, Mastodon, news) and Bluesky accounts
- [x] Shared feed fetching with conditional requests; background worker
- [x] User tags on sources; tag views
- [x] Layouts: timeline, grid, magazine
- [x] Content filters (contains / does not contain, by field, scoped to all, a tag, or a source)
- [x] Item categories (RSS/Atom `<category>`, Bluesky hashtags)
- [x] Source search: bundled directory + feeds followed on the instance + Bluesky typeahead
- [x] OPML import/export
- [x] Urdr has the feed engine → remove RSS, Substack, news and YouTube sources, OPML,
      and the directory from Skuldr
- [~] Update the README (done) and the signed-in home page to "publish and connect"

Not started, now Urdr's: rule-based tagging, more filter options, directory browsing,
full-text reading view, and the image proxy for feed images.

**Phase 1 — Connect (the MVP)**
- [ ] Move from Next.js to React Router 8 framework mode, as the feed pages are removed:
      port the OAuth routes, sessions and Drizzle code; rebuild the remaining pages on the
      shared kit
- [x] Installed desktop app that runs on its own, with its database on the computer. It wraps the
      Next.js app as it is, so the move above can wait
- [~] Sign-in as a public client: works as the unnamed local client. To do: put
      `site/oauth/desktop-client.json` on `skuldr.app` as a static file, and use it
- [x] Data export (instance JSON + repo CAR from the PDS)
- [ ] Bluesky accounts as people: follow and unfollow, home timeline, profiles
- [x] Threads and replies
- [x] Contacts moved to Valkyrie (January 1, 2027), which can link a person to their profile. Skuldr
      isn't told which accounts belong to someone's contacts. It keeps the social accounts: Bluesky
      now, and other platforms as far as each allows
- [~] Compose replies (done), posts and quotes (with link cards; reuse the SSRF-safe fetch for previews)
- [~] Likes (done) and reposts
- [ ] Share URL: `/share?text=…&url=…` opens the composer prefilled. Urdr and Verdandi link to it
- [ ] "Open in Urdr" on posted links, for the clean full-text view

**Phase 1b — Publish to your own websites**
- [x] Receive a finished draft from Verdandi (see *Handoffs*)
- [~] Edit a page's title, address, description and date in a simple form, and preview it in the
      site's own design (done). Pictures and their descriptions come from Verdandi
- [x] Publish it to a website as a file, in a way that works with any host
- [~] The website shows those files in its own design (one-time work in each site): the first is done
- [x] Several websites, each with its own settings (`sites.json`)
- [ ] Optionally post the link to Bluesky when publishing, and see the replies here
- [x] Update or take down a published page
- [ ] Photo galleries, with images resized before publishing
- [ ] Visit counts: a small cookie-free counter online, with the results shown in Skuldr
- [ ] Place a site's own React components in a page as blocks

**Phase 2 — Fediverse, rich media and privacy**
- [ ] ActivityPub: decide bridge (Bridgy Fed) or native (Fedify), so Mastodon people can
      follow and be followed
- [ ] Stories, reels + video pipeline
- [ ] Audience and threadgate controls with honest "public vs restricted" labels

**Phase 3 — Ecosystem**: Bluesky custom feed generators (following and building them),
plugins, Jetstream AppView, the website builder, AI site editing (see open questions).

**Platforms**
- [ ] Capacitor app for Android and iOS: push notifications, the system share sheet, and
      OAuth redirect back into the app through a custom URL scheme or universal link
- [ ] Apple and Google developer accounts; Windows code signing and macOS notarization

## Handoffs

Each handoff is a one-way send, so Skuldr works installed alone.

| From | To | What moves | How |
| --- | --- | --- | --- |
| Urdr | Skuldr | A link or quote to share | Share URL with prefilled text |
| Verdandi | Skuldr | A finished draft | Becomes a page **draft**; you publish it here |
| Skuldr | Urdr | A link someone posted | Opens in Urdr's full-text view |

Verdandi never posts directly: publishing goes through Skuldr so identity and the site
live in one place. Until Skuldr's share URL exists, Urdr shares through Bluesky's compose
intent.

## Shared packages

- **Lexicons** (`@norn-apps/atproto-lexicons`, in norns-kit): page, story, gallery, reel, theme, template, and the
  opt-in feed subscription. Verdandi's publish action and Skuldr agree on the format here.
- **Fetch and extract**: the SSRF-safe fetch layer and Readability extraction. Urdr owns
  it; Skuldr uses it for link previews.
- **AT Protocol identity**: one sign-in, so Urdr can later sync its shelf and highlights.

## Long-term: page builder

**Kept as a long-term goal (Jan 1, 2027).** Nothing here is scheduled. It was designed for a
shared, hosted instance with public pages at `/@handle`, so revisit that before starting.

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
5. **Long text comes from Verdandi.** The builder edits layout and short copy (headings,
   captions, bios). Essays and long pages are written in Verdandi and arrive as drafts.

### Pieces

| Piece | Approach |
| --- | --- |
| Section library | Built-ins first: hero, text, image + text, gallery, links, columns, recent posts (your latest posts), embed (allow-listed: YouTube, Bluesky post, map), contact. Each = schema + component + default content + thumbnail. The old "feed" section showed a tag's feed items; tags move to Urdr, so it becomes "recent posts". |
| Inline text editing | ProseMirror-based editor (TipTap) limited to a small mark set (bold, italic, link, headings, lists). Stored as structured rich text, not HTML/Markdown. Replace `markdownBlock` in `app.skuldr.page` with this format before anything is published. The lexicons package ships a Markdown → rich text converter so Verdandi's Markdown drafts import cleanly. |
| Layout editing | Add/reorder/duplicate/delete sections (dnd-kit); per-section settings panel (alignment, background, spacing, variant). Columns are a section type, not free positioning: keeps pages responsive. |
| Theme | The existing token set (colors, fonts, radius, width) edited in a side panel with live preview. |
| Drafts and history | `site_drafts` table: JSON document per page + revision rows. Undo/redo in the client; "restore version" from history. Verdandi drafts land here. |
| Publish | Validate against the lexicon, then write `app.skuldr.page` / `app.skuldr.theme` records. Instances render `/@handle` from the published records, so the site works on any instance. |
| Templates gallery | `app.skuldr.template` records (sections + theme + preview image), browsable and installable. |
| AI (Phase 3, open question) | The model outputs a change set against the same section schema (e.g. "set theme.fontBody", "insert section after X"). It lands as a draft revision like any manual edit. |

### Order of work

1. Section schema + renderer + `/@handle` public page (read-only, from records).
2. Sidebar editing of sections and theme, with drafts, history and publish.
3. Import a Verdandi draft as a page or story draft.
4. Inline text editing and drag-to-reorder on the live canvas.
5. Template library and sharing.
6. Custom domains per user site (Caddy on-demand TLS).

## Open questions

- [ ] **Mastodon:** people you follow here (through ActivityPub), or feeds in Urdr?
- [ ] **ActivityPub:** Bridgy Fed or native Fedify?
- [ ] **AI site editing:** the boundaries give AI to Verdandi only. Keep a narrow,
      layout-and-theme-only AI here, or drop it and leave all AI in Verdandi?
- [x] **Verdandi → Skuldr transport:** a folder, `Documents/Skuldr/Drafts`. Skuldr doesn't have to be open
- [x] **How pages reach a website:** files in its folder, and then its own command. AT Protocol
      records could be added later.
- [ ] **Visit counter:** an existing open-source one, or a small one of our own?
