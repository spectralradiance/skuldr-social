import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import { env } from '../env'
import { fetchBskyAuthor, resolveBskyAccount } from './bsky'
import { filterCondition, type ContentFilter } from './filters'

const { feeds, items, subscriptions, tags, subscriptionTags } = schema

/**
 * RSS feeds were followed here before Urdr took them over. Any left in the database are ignored,
 * not deleted, and are still in the data export.
 */
const isPerson = eq(feeds.kind, 'bsky_author')

/**
 * Puts a Bluesky account, by DID or handle, in someone's feed. Its row is shared by everyone here
 * who added it, so its posts are fetched once.
 */
export async function addSubscription(userDid: string, actor: string) {
  const { did } = await resolveBskyAccount(actor)
  const db = await getDb()
  await db.insert(feeds).values({ kind: 'bsky_author', url: did }).onConflictDoNothing()
  const [feed] = await db.select().from(feeds).where(eq(feeds.url, did))
  if (!feed.lastFetchedAt) await refreshFeed(feed.id)
  await db.insert(subscriptions).values({ userDid, feedId: feed.id }).onConflictDoNothing()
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
    const result = await fetchBskyAuthor(feed.url)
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
            link: sql`excluded.link`,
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
        handle: result.handle,
        avatar: result.avatar,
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

/** Fetch the posts of people who haven't been looked at in FEED_REFRESH_MINUTES. */
export async function refreshStaleFeeds({
  limit = 50,
  userDid,
}: { limit?: number; userDid?: string } = {}) {
  const db = await getDb()
  const cutoff = new Date(Date.now() - env.feedRefreshMinutes * 60_000)
  const stale = and(isPerson, or(isNull(feeds.lastFetchedAt), lt(feeds.lastFetchedAt, cutoff)))
  const rows = userDid
    ? await db
        .select({ id: feeds.id })
        .from(feeds)
        .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
        .where(and(eq(subscriptions.userDid, userDid), stale))
        // Longest waiting first, or with many people some would never get a turn.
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

/** The people in someone's feed; with `all`, also any RSS feeds left from before. */
export async function listSubscriptions(userDid: string, { all = false } = {}) {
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
      handle: feeds.handle,
      avatar: feeds.avatar,
      lastFetchedAt: feeds.lastFetchedAt,
      lastError: feeds.lastError,
    })
    .from(subscriptions)
    .innerJoin(feeds, eq(feeds.id, subscriptions.feedId))
    .where(and(eq(subscriptions.userDid, userDid), all ? undefined : isPerson))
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
    .innerJoin(subscriptionTags, eq(subscriptionTags.tagId, tags.id))
    .innerJoin(subscriptions, eq(subscriptions.id, subscriptionTags.subscriptionId))
    .innerJoin(feeds, eq(feeds.id, subscriptions.feedId))
    .where(and(eq(tags.userDid, userDid), isPerson))
    .groupBy(tags.id, tags.name)
    .orderBy(asc(sql`lower(${tags.name})`))
}

export type FeedQuery = { tag?: string; before?: Date; filters?: ContentFilter[]; limit?: number }

export async function getTimeline(userDid: string, q: FeedQuery = {}) {
  const db = await getDb()
  const limit = q.limit ?? 60
  const conditions = [eq(subscriptions.userDid, userDid), isPerson]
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
      uri: items.guid,
      url: items.url,
      summary: items.summary,
      imageUrl: items.imageUrl,
      images: items.images,
      link: items.link,
      categories: items.categories,
      publishedAt: items.publishedAt,
      name: sql<string>`coalesce(${subscriptions.customTitle}, ${feeds.title}, ${feeds.url})`,
      handle: feeds.handle,
      avatar: feeds.avatar,
    })
    .from(items)
    .innerJoin(feeds, eq(feeds.id, items.feedId))
    .innerJoin(subscriptions, eq(subscriptions.feedId, feeds.id))
    .where(and(...conditions))
    .orderBy(desc(items.publishedAt))
    .limit(limit)
}

export type TimelineItem = Awaited<ReturnType<typeof getTimeline>>[number]
