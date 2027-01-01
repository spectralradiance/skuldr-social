import { and, eq, inArray } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import { getBskyFollows, getSimilarAccounts, searchPeople, type Person } from './feeds/bsky'

const { feeds, subscriptions } = schema

/** How many accounts suggestions are drawn from each time. */
const SEEDS = 4

/** The Bluesky accounts already in someone's feed. */
async function accountsInFeed(userDid: string) {
  const db = await getDb()
  const rows = await db
    .select({ did: feeds.url })
    .from(subscriptions)
    .innerJoin(feeds, eq(feeds.id, subscriptions.feedId))
    .where(and(eq(subscriptions.userDid, userDid), eq(feeds.kind, 'bsky_author')))
  return new Set(rows.map((r) => r.did))
}

/** Take turns between lists, so one account's suggestions don't fill the page. */
export function interleave(lists: Person[][], skip: Set<string>, limit: number): Person[] {
  const seen = new Set(skip)
  const out: Person[] = []
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const person = list[i]
      if (!person || seen.has(person.did)) continue
      seen.add(person.did)
      out.push(person)
      if (out.length === limit) return out
    }
  }
  return out
}

async function suggest(userDid: string, inFeed: Set<string>) {
  // A different few each visit; someone new here gets suggestions from their own account.
  const seeds = [...inFeed]
    .map((did) => ({ did, at: Math.random() }))
    .toSorted((a, b) => a.at - b.at)
    .slice(0, SEEDS)
    .map((s) => s.did)
  const lists = await Promise.allSettled((seeds.length ? seeds : [userDid]).map(getSimilarAccounts))
  const found = lists.flatMap((l) => (l.status === 'fulfilled' ? [l.value] : []))
  return found.length ? interleave(found, new Set([...inFeed, userDid]), 15) : null
}

/** Everything the People page shows. A part Bluesky didn't answer for is null. */
export async function findPeople(userDid: string, q: string) {
  const inFeed = await accountsInFeed(userDid)
  if (q) {
    const results = await searchPeople(q).catch(() => null)
    return { inFeed, results, similar: null, follows: null }
  }
  const [similar, follows] = await Promise.all([
    suggest(userDid, inFeed),
    getBskyFollows(userDid).catch(() => null),
  ])
  return {
    inFeed,
    results: null,
    similar,
    follows: follows && follows.filter((p) => !inFeed.has(p.did)),
  }
}

/** Put many accounts in someone's feed at once. Their posts arrive as the feeds are refreshed. */
export async function addPeople(userDid: string, people: Person[]) {
  if (!people.length) return
  const db = await getDb()
  await db
    .insert(feeds)
    .values(
      people.map((p) => ({
        kind: 'bsky_author' as const,
        url: p.did,
        title: p.name,
        siteUrl: `https://bsky.app/profile/${p.handle}`,
        handle: p.handle,
        avatar: p.avatar,
      })),
    )
    .onConflictDoNothing()
  const rows = await db
    .select({ id: feeds.id })
    .from(feeds)
    .where(
      inArray(
        feeds.url,
        people.map((p) => p.did),
      ),
    )
  await db
    .insert(subscriptions)
    .values(rows.map((r) => ({ userDid, feedId: r.id })))
    .onConflictDoNothing()
}
