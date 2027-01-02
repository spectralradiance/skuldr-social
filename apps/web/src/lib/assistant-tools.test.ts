import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { schema, type DB } from '@/db'
import { skuldrTools } from './assistant-tools'
import { copyOfDatabase } from './database-copy'

const me = 'did:plc:me'
const other = 'did:plc:other'
const kept = globalThis as unknown as { skuldrDb?: Promise<DB> }
let dir: string
let live: PGlite
let copy: PGlite

/** The database stays open, as Skuldr would have it, and is read from a copy. */
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'skuldr-'))
  live = new PGlite(path.join(dir, 'db'))
  const db = drizzle(live, { schema })
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') })
  const day = (d: number) => new Date(Date.UTC(2026, 11, d))
  await db.insert(schema.users).values([
    { did: me, createdAt: day(1) },
    { did: other, createdAt: day(2) },
  ])
  await db.insert(schema.oauthSessions).values([
    { sub: me, value: {}, updatedAt: day(20) },
    { sub: other, value: {}, updatedAt: day(10) },
  ])
  const [friend] = await db
    .insert(schema.feeds)
    .values({
      kind: 'bsky_author',
      url: 'did:plc:friend',
      title: 'Ines Okafor',
      handle: 'ines.example',
    })
    .returning()
  const [sub] = await db
    .insert(schema.subscriptions)
    .values({ userDid: me, feedId: friend!.id })
    .returning()
  const [tag] = await db.insert(schema.tags).values({ userDid: me, name: 'Writers' }).returning()
  await db.insert(schema.subscriptionTags).values({ subscriptionId: sub!.id, tagId: tag!.id })
  const post = (id: string, summary: string, d: number) => ({
    feedId: friend!.id,
    guid: `at://did:plc:friend/app.bsky.feed.post/${id}`,
    kind: 'post' as const,
    summary,
    publishedAt: day(d),
  })
  await db
    .insert(schema.items)
    .values([
      post('3a', 'Walked the river at dawn', 3),
      post('3b', 'Rivers and spoilers for the finale', 4),
      post('3c', 'Bread day', 5),
    ])
  await db.insert(schema.contentFilters).values({ userDid: me, value: 'spoilers' })
  await db.insert(schema.contacts).values([
    { userDid: me, name: 'River Lane', emails: ['river@example.com'], tags: ['Editors'] },
    { userDid: other, name: 'Riverside Press', emails: [], tags: [] },
  ])

  copy = await PGlite.create({ loadDataDir: await copyOfDatabase(path.join(dir, 'db')) })
  kept.skuldrDb = Promise.resolve(drizzle(copy, { schema }) as unknown as DB)
}, 60_000)

afterAll(async () => {
  delete kept.skuldrDb
  await Promise.all([live?.close(), copy?.close()])
  await rm(dir, { recursive: true, force: true })
})

const use = async (name: string, input = {}) =>
  (
    await skuldrTools()
      .find((t) => t.name === name)!
      .run(input)
  ).content

it('finds posts, people and contacts of whoever signed in last', async () => {
  const found = await use('search', { words: 'river' })
  const { found: counts, posts } = JSON.parse(found) as {
    found: object
    posts: { text: string; link: string }[]
  }
  expect(counts).toEqual({ posts: 1, people: 0, contacts: 1 })
  expect(posts[0]!.text).toBe('Walked the river at dawn')
  expect(decodeURIComponent(posts[0]!.link)).toBe('norn://skuldr/post/did%3Aplc%3Afriend/3a')
  // What’s muted, another account’s, or an email address isn’t given.
  expect(found).not.toMatch(/spoilers|Riverside|river@example/)
})

it('lists people and their newest posts', async () => {
  expect(JSON.parse(await use('list_people', { tag: 'writers' }))).toEqual([
    {
      name: 'Ines Okafor',
      handle: 'ines.example',
      profile: 'https://bsky.app/profile/ines.example',
      tags: ['Writers'],
    },
  ])
  expect(await use('list_people', { tag: 'painters' })).toBe('[]')
  const newest = JSON.parse(
    await use('latest_posts', { by: '@ines.example', limit: 1 }),
  ) as object[]
  expect(newest).toMatchObject([{ text: 'Bread day', posted: '2026-12-05' }])
})

it('leaves the live database as it is', async () => {
  const before = (await readdir(path.join(dir, 'db'))).toSorted()
  await copy.query(`insert into users (did) values ('did:plc:new')`)
  await copyOfDatabase(path.join(dir, 'db'))
  expect((await readdir(path.join(dir, 'db'))).toSorted()).toEqual(before)
  const { rows } = await live.query<{ n: number }>('select count(*)::int as n from users')
  expect(rows).toEqual([{ n: 2 }])
})
