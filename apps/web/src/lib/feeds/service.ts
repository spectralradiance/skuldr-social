import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import type { FeedKind } from '@/db/schema'
import { env } from '../env'
import { fetchBskyAuthor, resolveBskyAccount } from './bsky'
import { discoverFeedUrl, fetchRss } from './rss'
import { filterCondition, type ContentFilter } from './filters'

const { feeds, items, subscriptions, tags, subscriptionTags } = schema

const HANDLE_RE = /^@?([a-z0-9-]+\.)+[a-z]{2,}$/i

/**
 * Classify user input as a Bluesky account or a web address. With `isFeedUrl`
 * (OPML import) the URL is used as-is rather than discovered, so a feed that's
 * temporarily down is still subscribed and retried later.
 */
export async function resolveSource(
  input: string,
  { isFeedUrl = false } = {},
): Promise<{ kind: FeedKind; url: string }> {
  const raw = input.trim()
  const bskyProfile = raw.match(/^https?:\/\/bsky\.app\/profile\/([^/?#]+)/i)?.[1]
  const isHandle =
    HANDLE_RE.test(raw) && (raw.startsWith('@') || raw.toLowerCase().endsWith('.bsky.social'))
  if (bskyProfile || raw.startsWith('did:') || isHandle) {
    const account = await resolveBskyAccount((bskyProfile ?? raw).replace(/^@/, ''))
    return { kind: 'bsky_author', url: account.did }
  }
  // A bare domain like "example.substack.com" is treated as a website.
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  if (isFeedUrl) return { kind: 'rss', url: new URL(url).toString() }
  return { kind: 'rss', url: await discoverFeedUrl(url) }
}

async function upsertFeed(kind: FeedKind, url: string) {
  const db = await getDb()
  const [existing] = await db.select().from(feeds).where(eq(feeds.url, url))
  if (existing) return existing
  const [created] = await db.insert(feeds).values({ kind, url }).onConflictDoNothing().returning()
  return created ?? (await db.select().from(feeds).where(eq(feeds.url, url)))[0]
}

export async function addSubscription(
  userDid: string,
  input: string,
  tagNames: string[] = [],
  opts: { isFeedUrl?: boolean } = {},
) {
  const db = await getDb()
  const { kind, url } = await resolveSource(input, opts)
  const feed = await upsertFeed(kind, url)
  if (!feed.lastFetchedAt) await refreshFeed(feed.id)

  const [sub] = await db
    .insert(subscriptions)
    .values({ userDid, feedId: feed.id })
    .onConflictDoUpdate({
      target: [subscriptions.userDid, subscriptions.feedId],
      set: { feedId: feed.id },
    })
    .returning()
  if (tagNames.length) await setSubscriptionTags(userDid, sub.id, tagNames, { merge: true })
  return sub
}

export async function removeSubscription(userDid: string, subscriptionId: number) {
  const db = await getDb()
  await db
    .delete(subscriptions)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userDid, userDid)))
}

export function normalizeTags(names: string[]) {
  return [...new Set(names.map((n) => n.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 20)
}

export async function setSubscriptionTags(
  userDid: string,
  subscriptionId: number,
  rawNames: string[],
  { merge = false } = {},
) {
  const db = await getDb()
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userDid, userDid)))
  if (!sub) throw new Error('Subscription not found')

  const names = normalizeTags(rawNames)
  if (names.length) {
    await db
      .insert(tags)
      .values(names.map((name) => ({ userDid, name })))
      .onConflictDoNothing()
  }
  const tagRows = names.length
    ? await db
        .select()
        .from(tags)
        .where(and(eq(tags.userDid, userDid), inArray(tags.name, names)))
    : []

  if (!merge)
    await db.delete(subscriptionTags).where(eq(subscriptionTags.subscriptionId, subscriptionId))
  if (tagRows.length) {
    await db
      .insert(subscriptionTags)
      .values(tagRows.map((t) => ({ subscriptionId, tagId: t.id })))
      .onConflictDoNothing()
  }
  // Drop tags no longer used by any subscription.
  await db.execute(sql`
    delete from ${tags} where ${tags.userDid} = ${userDid}
      and not exists (select 1 from ${subscriptionTags} st where st.tag_id = ${tags.id})`)
}

export async function refreshFeed(feedId: number) {
  const db = await getDb()
  const [feed] = await db.select().from(feeds).where(eq(feeds.id, feedId))
  if (!feed) return

  try {
    const result =
      feed.kind === 'bsky_author'
        ? await fetchBskyAuthor(feed.url)
        : await fetchRss(feed.url, { etag: feed.etag, lastModified: feed.lastModified })

    if (result === 'not-modified') {
      await db
        .update(feeds)
        .set({ lastFetchedAt: new Date(), lastError: null })
        .where(eq(feeds.id, feedId))
      return
    }

    if (result.items.length) {
      await db
        .insert(items)
        .values(result.items.map((it) => ({ ...it, feedId })))
        .onConflictDoUpdate({
          target: [items.feedId, items.guid],
          set: {
            title: sql`excluded.title`,
            summary: sql`excluded.summary`,
            imageUrl: sql`excluded.image_url`,
            images: sql`excluded.images`,
            url: sql`excluded.url`,
            categories: sql`excluded.categories`,
          },
        })
    }
    await db
      .update(feeds)
      .set({
        title: result.title ?? feed.title,
        siteUrl: result.siteUrl ?? feed.siteUrl,
        etag: result.etag ?? null,
        lastModified: result.lastModified ?? null,
        lastFetchedAt: new Date(),
        lastError: null,
      })
      .where(eq(feeds.id, feedId))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await db
      .update(feeds)
      .set({ lastFetchedAt: new Date(), lastError: message.slice(0, 500) })
      .where(eq(feeds.id, feedId))
  }
}

/** Refresh feeds that haven't been fetched in FEED_REFRESH_MINUTES. */
export async function refreshStaleFeeds({
  limit = 50,
  userDid,
}: { limit?: number; userDid?: string } = {}) {
  const db = await getDb()
  const cutoff = new Date(Date.now() - env.feedRefreshMinutes * 60_000)
  const stale = or(isNull(feeds.lastFetchedAt), lt(feeds.lastFetchedAt, cutoff))
  const rows = userDid
    ? await db
        .select({ id: feeds.id })
        .from(feeds)
        .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
        .where(and(eq(subscriptions.userDid, userDid), stale))
        // Longest waiting first, or with many sources some would never get a turn.
        .orderBy(sql`${feeds.lastFetchedAt} asc nulls first`)
        .limit(limit)
    : await db
        .select({ id: feeds.id })
        .from(feeds)
        .where(
          and(stale, sql`exists (select 1 from ${subscriptions} s where s.feed_id = ${feeds.id})`),
        )
        .orderBy(sql`${feeds.lastFetchedAt} asc nulls first`)
        .limit(limit)

  // Small concurrency pool: polite to upstreams, fast enough for one instance.
  const queue = rows.map((r) => r.id)
  await Promise.all(
    Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) await refreshFeed(id)
    }),
  )
  return rows.length
}

export async function listSubscriptions(userDid: string) {
  const db = await getDb()
  const subs = await db
    .select({
      id: subscriptions.id,
      customTitle: subscriptions.customTitle,
      feedId: feeds.id,
      kind: feeds.kind,
      url: feeds.url,
      title: feeds.title,
      siteUrl: feeds.siteUrl,
      lastFetchedAt: feeds.lastFetchedAt,
      lastError: feeds.lastError,
    })
    .from(subscriptions)
    .innerJoin(feeds, eq(feeds.id, subscriptions.feedId))
    .where(eq(subscriptions.userDid, userDid))
    .orderBy(asc(sql`lower(coalesce(${subscriptions.customTitle}, ${feeds.title}, ${feeds.url}))`))

  const tagLinks = subs.length
    ? await db
        .select({ subscriptionId: subscriptionTags.subscriptionId, name: tags.name })
        .from(subscriptionTags)
        .innerJoin(tags, eq(tags.id, subscriptionTags.tagId))
        .where(
          inArray(
            subscriptionTags.subscriptionId,
            subs.map((s) => s.id),
          ),
        )
    : []

  return subs.map((s) => ({
    ...s,
    tags: tagLinks
      .filter((t) => t.subscriptionId === s.id)
      .map((t) => t.name)
      .toSorted(),
  }))
}

export async function listTags(userDid: string) {
  const db = await getDb()
  return db
    .select({ name: tags.name, count: sql<number>`count(${subscriptionTags.subscriptionId})::int` })
    .from(tags)
    .leftJoin(subscriptionTags, eq(subscriptionTags.tagId, tags.id))
    .where(eq(tags.userDid, userDid))
    .groupBy(tags.id, tags.name)
    .orderBy(asc(sql`lower(${tags.name})`))
}

export type FeedQuery = { tag?: string; before?: Date; filters?: ContentFilter[]; limit?: number }

export async function getTimeline(userDid: string, q: FeedQuery = {}) {
  const db = await getDb()
  const limit = q.limit ?? 60
  const conditions = [eq(subscriptions.userDid, userDid)]
  if (q.before) conditions.push(lt(items.publishedAt, q.before))
  if (q.tag) {
    conditions.push(sql`exists (
      select 1 from ${subscriptionTags} st join ${tags} t on t.id = st.tag_id
      where st.subscription_id = ${subscriptions.id} and t.name = ${q.tag})`)
  }
  for (const f of q.filters ?? []) conditions.push(filterCondition(f))

  return db
    .select({
      id: items.id,
      kind: items.kind,
      title: items.title,
      url: items.url,
      author: items.author,
      summary: items.summary,
      imageUrl: items.imageUrl,
      images: items.images,
      categories: items.categories,
      publishedAt: items.publishedAt,
      sourceTitle: sql<string>`coalesce(${subscriptions.customTitle}, ${feeds.title}, ${feeds.url})`,
      sourceKind: feeds.kind,
    })
    .from(items)
    .innerJoin(feeds, eq(feeds.id, items.feedId))
    .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
    .where(and(...conditions))
    .orderBy(desc(items.publishedAt))
    .limit(limit)
}

export type TimelineItem = Awaited<ReturnType<typeof getTimeline>>[number]
