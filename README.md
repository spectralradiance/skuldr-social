# Skuldr Social

An open, self-hostable place to publish and connect on the AT Protocol. Sign in with
your Bluesky/Atmosphere account, follow people, post and reply, and build a personal
site from pages, galleries and stories that live in your own repo.

Skuldr is one of three Norn apps: **Urdr Reader** is for reading, **Verdandi Writer**
for writing, and Skuldr for publishing and people. See [docs/PLAN.md](docs/PLAN.md)
for the plan and roadmap.

## What works today

- AT Protocol OAuth sign-in (no passwords stored)
- Find people on Bluesky, by search, from who you follow there, or from suggestions, and read
  their posts in one feed
- Like posts, and open any post to read its conversation and reply. Likes and replies are public
  and live in your own repo, as on Bluesky
- Tags for people, tag views, and timeline / grid / magazine layouts
- Contacts: a private address book of names, emails, links and tags. It's kept in the instance's
  database and never written to your repo
- Filters: contains / does not contain on text, author or hashtag, case-sensitive or not, for
  everyone, a tag, or one person
- Gjallarhorn, which keeps the Norn apps up to date, can look up people, posts and contacts for its
  chat. It only reads, and email addresses are kept back
- JSON export of instance data; repo (.car) download from your PDS

RSS, Substack and news feeds, and OPML, were here first and are now in Urdr Reader. A feed left
in an older database isn't shown, but it's still in the JSON export.

## Local development

Requires Node 22+. No database setup: without `DATABASE_URL` the app uses
embedded Postgres (PGlite) in `apps/web/.data`.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000 (use `127.0.0.1`, not `localhost`: AT Protocol's
loopback OAuth client requires it). To try the UI without a Bluesky account,
put `ALLOW_DEV_LOGIN=1` in `apps/web/.env.local`.

Other commands:

```bash
npm run typecheck
npm run build
npm run gen-keys -w @skuldr/web       # OAuth signing key for production
npm run check:oauth -w @skuldr/web    # sanity-check the production OAuth client config
npm run db:generate -w @skuldr/web    # new migration after editing src/db/schema.ts
```

## Desktop app

```bash
npm run desktop    # build it and open it
```

It runs the web app's server on your computer, for its own window only: anything else that asks
gets refused. Your records are in `Documents/Skuldr`, and nothing is hosted. Signing in opens your
browser, which comes back to an address on your computer. `SKULDR_USER_DATA` runs it on records
of its own, for a test. It's installed and updated by
[norns-kit's installer](https://github.com/spectralradiance/norns-kit/tree/main/installer).

`site/oauth/desktop-client.json` describes the app to the server you sign in on. It isn't online
or used yet: until it is, the app signs in as AT Protocol's unnamed local client.

## Publishing to your own sites

In the desktop app, **Pages** takes a finished text from [Verdandi](https://github.com/spectralradiance/verdandi-writer)
(Export, then Send to Skuldr) and puts it on a website of yours. You give it a title, an address and a
line about it, look at it in the site's own design, and publish it. It can be changed or taken down later.

It works with any site built from Markdown files in a folder on your computer, wherever it's hosted. List
yours in `Documents/Skuldr/sites.json`:

```json
[
  {
    "id": "my-site",
    "name": "example.com",
    "url": "https://example.com",
    "folder": "C:/path/to/the/site",
    "text": "src/content/writing",
    "pictures": "public/writing",
    "picturesUrl": "/writing",
    "page": "/writing/{address}/",
    "preview": "npm run dev",
    "publish": "npm run deploy"
  }
]
```

`text` is where its Markdown files go, each with a `title`, `summary` and `date` at the top. `pictures` gets
a folder for each page, and `picturesUrl` is how the site's addresses for them begin. `preview` has to say
the local address it opens, and `publish` has to put the whole site online and fail if it can't.

- The preview runs on a copy of the site in the temporary folder, without its `.env` files, so what isn't
  published is never in the real one.
- If publishing fails, the site's folder is put back as it was.
- JPEG, PNG, WebP and AVIF pictures are made anew, at most 2000 pixels a side and without what the camera
  added, such as where it was taken.
- Pages are kept as files in `Documents/Skuldr/Pages`. A draft arrives as a folder in `Documents/Skuldr/Drafts`
  with `draft.json` (`format` is `norn-draft/1`), `text.md` and `pictures/`.

## Self-hosting

You need a server with Docker and a domain pointing at it (AT Protocol OAuth
requires public HTTPS; Caddy gets the certificate automatically).

```bash
cp .env.docker.example .env   # fill in DOMAIN, secrets, and OAUTH_PRIVATE_KEYS
docker compose up -d
```

This runs Postgres, the web app, a background worker that fetches posts, and Caddy.

### On one machine, without Docker

A small instance can run as a single Node process on the embedded database (PGlite) instead
of Postgres, with posts refreshed from the web process. In `apps/web/.env.production.local`:

```bash
PUBLIC_URL=https://social.example.com
PGLITE_DIR=/path/outside/the/repo/skuldr-db   # back this folder up
SESSION_SECRET=...                            # openssl rand -hex 32
OAUTH_PRIVATE_KEYS=...                        # npm run gen-keys -w @skuldr/web
```

Then `npm run build` and `npm run start -w @skuldr/web -- -p 3100`, and put HTTPS in front of
it. A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
does that without opening ports: route the domain to `http://127.0.0.1:3100`.

## Layout

```
desktop/             the desktop app's window, and what runs the server for it
apps/web/            Next.js app, background worker, Drizzle schema + migrations
  src/lib/feeds/     people's posts from Bluesky, likes, replies, tags and filters
  src/lib/oauth.ts   AT Protocol OAuth client (loopback in dev, confidential in prod)
docs/PLAN.md         plan review and phased roadmap
```

The draft `app.skuldr.*` lexicons (feed subscription, page, story, gallery, reel, theme) live
in [norns-kit](https://github.com/spectralradiance/norns-kit/tree/main/packages/atproto-lexicons)
as `@norn-apps/atproto-lexicons`, shared with the other Norn apps.

## License

[GPL-3.0-or-later](LICENSE). Forks and modified versions you distribute must
also be released under the GPL. An [additional permission](LICENSE-EXCEPTION) allows
distribution through app stores such as Apple's, as long as the source stays freely
available elsewhere. Contributions are accepted under the same terms.
