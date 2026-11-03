# rhyza

An open, self-hostable social reader on the AT Protocol. Sign in with your
Bluesky/Atmosphere account and read Bluesky accounts, Substacks, news sites,
YouTube channels and Mastodon profiles in one feed, organized by your own tags.

See [docs/PLAN.md](docs/PLAN.md) for the plan review and roadmap.

## What works today

- AT Protocol OAuth sign-in (no passwords stored)
- Find sources by name (verified directory, feeds others here follow, Bluesky accounts), or paste a site, feed URL, or `@handle`; feeds are auto-discovered
- Tags per source, tag views, and timeline / grid / magazine layouts
- Content filters: contains / does not contain on title, text, author or category, case-sensitive or not, for everything, a tag, or one source
- OPML import and export; JSON export of instance data; repo (.car) download from your PDS
- Each upstream feed is fetched once per instance, with ETag/Last-Modified caching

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
npm run gen-keys -w @rhyza/web       # OAuth signing key for production
npm run check:oauth -w @rhyza/web    # sanity-check the production OAuth client config
npm run db:generate -w @rhyza/web    # new migration after editing src/db/schema.ts
```

## Self-hosting

You need a server with Docker and a domain pointing at it (AT Protocol OAuth
requires public HTTPS; Caddy gets the certificate automatically).

```bash
cp .env.docker.example .env   # fill in DOMAIN, secrets, and OAUTH_PRIVATE_KEYS
docker compose up -d
```

This runs Postgres, the web app, a background feed worker, and Caddy.

## Layout

```
apps/web/            Next.js app, feed worker, Drizzle schema + migrations
  src/lib/feeds/     source discovery, RSS + Bluesky fetchers, SSRF-safe fetch, OPML
  src/lib/oauth.ts   AT Protocol OAuth client (loopback in dev, confidential in prod)
packages/lexicons/   draft app.rhyza.* lexicons (gallery, story, reel, page, theme, subscription)
docs/PLAN.md         plan review and phased roadmap
```

## License

[GPL-3.0-or-later](LICENSE). Forks and modified versions you distribute must
also be released under the GPL.
