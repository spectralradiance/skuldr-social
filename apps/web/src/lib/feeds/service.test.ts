import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { schema, type DB } from '@/db'

const db = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('@/db', async (original) => ({
  ...(await original<typeof import('@/db')>()),
  getDb: () => Promise.resolve(db.current),
}))

const { listFilters } = await import('./filters')
const { getTimeline, listSubscriptions, listTags } = await import('./service')

const did = 'did:plc:reader'
let dir: string
let client: PGlite

/** Someone with a person and an RSS feed from before Urdr took feeds over, each tagged. */
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'skuldr-'))
  client = new PGlite(path.join(dir, 'db'))
  const local = drizzle(client, { schema }) as unknown as DB
  await migrate(local as never, { migrationsFolder: path.join(process.cwd(), 'drizzle') })
  db.current = local
  await local.insert(schema.users).values({ did })
  for (const [kind, url, name] of [
    ['bsky_author', 'did:plc:friend', 'Friends'],
    ['rss', 'https://example.com/feed', 'News'],
  ] as const) {
    const [feed] = await local.insert(schema.feeds).values({ kind, url }).returning()
    const [sub] = await local
      .insert(schema.subscriptions)
      .values({ userDid: did, feedId: feed.id })
      .returning()
    const [tag] = await local.insert(schema.tags).values({ userDid: did, name }).returning()
    await local.insert(schema.subscriptionTags).values({ subscriptionId: sub.id, tagId: tag.id })
    await local
      .insert(schema.items)
      .values({ feedId: feed.id, guid: url, summary: name, publishedAt: new Date() })
  }
  await client.query(
    `insert into content_filters (user_did, field, op, value) values
      ($1, 'title', 'contains', 'x'), ($1, 'any', 'not_contains', 'spam')`,
    [did],
  )
}, 30_000)

afterAll(async () => {
  await client.close()
  await rm(dir, { recursive: true, force: true })
})

describe('RSS feeds left from before', () => {
  it('are out of the feed, its people, tags and filters', async () => {
    const filters = await listFilters(did, { enabledOnly: true })
    expect(filters.map((f) => f.value)).toEqual(['spam'])
    const posts = await getTimeline(did, { filters })
    expect(posts.map((p) => p.summary)).toEqual(['Friends'])
    expect((await listSubscriptions(did)).map((s) => s.url)).toEqual(['did:plc:friend'])
    expect(await listTags(did)).toEqual([{ name: 'Friends', count: 1 }])
  })

  it('are still there to export', async () => {
    const all = await listSubscriptions(did, { all: true })
    expect(all.map((s) => [s.url, s.tags])).toEqual([
      ['did:plc:friend', ['Friends']],
      ['https://example.com/feed', ['News']],
    ])
  })
})
