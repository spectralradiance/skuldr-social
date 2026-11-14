import { and, count, desc, eq, ilike, or } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import { searchBskyAccounts } from '../feeds/bsky'
import feeds from './feeds.json'

export type DirectoryEntry = { title: string; feedUrl: string; siteUrl: string | null; category: string }

export type Suggestion = {
  source: 'directory' | 'instance' | 'bluesky'
  title: string
  // What gets submitted to "add source": a feed URL or an @handle.
  value: string
  detail: string | null
  avatar?: string | null
}

const directory = feeds as DirectoryEntry[]

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')

/** Rank: title prefix > word prefix > substring > category/URL match. */
function scoreEntry(e: DirectoryEntry, q: string): number {
  const title = fold(e.title)
  if (title.startsWith(q)) return 100 - title.length / 100
  if (title.split(/[\s—\-()/.]+/).some((w) => w.startsWith(q))) return 80
  if (title.includes(q)) return 60
  if (fold(e.category).startsWith(q)) return 40
  if (fold(e.siteUrl ?? e.feedUrl).includes(q)) return 30
  return 0
}

export function searchDirectory(query: string, limit = 8): Suggestion[] {
  const q = fold(query.trim())
  if (!q) return []
  return directory
    .map((e) => ({ e, s: scoreEntry(e, q) }))
    .filter((x) => x.s > 0)
    .toSorted((a, b) => b.s - a.s || a.e.title.localeCompare(b.e.title))
    .slice(0, limit)
    .map(({ e }) => ({
      source: 'directory' as const,
      title: e.title,
      value: e.feedUrl,
      detail: `${e.category} · ${hostOf(e.siteUrl ?? e.feedUrl)}`,
    }))
}

/** Feeds other people on this instance already follow, most-followed first. */
async function searchInstance(query: string, limit = 5): Promise<Suggestion[]> {
  const db = await getDb()
  const pattern = `%${query.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const rows = await db
    .select({
      kind: schema.feeds.kind,
      url: schema.feeds.url,
      title: schema.feeds.title,
      siteUrl: schema.feeds.siteUrl,
      followers: count(schema.subscriptions.id),
    })
    .from(schema.feeds)
    .innerJoin(schema.subscriptions, eq(schema.subscriptions.feedId, schema.feeds.id))
    .where(
      and(
        eq(schema.feeds.kind, 'rss'),
        or(ilike(schema.feeds.title, pattern), ilike(schema.feeds.siteUrl, pattern)),
      ),
    )
    .groupBy(schema.feeds.id)
    .orderBy(desc(count(schema.subscriptions.id)))
    .limit(limit)
  return rows
    .map((r) => ({
      source: 'instance' as const,
      title: r.title ?? r.url,
      value: r.url,
      detail: `${r.followers} ${r.followers === 1 ? 'reader' : 'readers'} here · ${hostOf(r.siteUrl ?? r.url)}`,
    }))
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export async function suggestSources(query: string): Promise<Suggestion[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const [instance, bluesky] = await Promise.all([
    searchInstance(q).catch(() => []),
    searchBskyAccounts(q.replace(/^@/, ''), 4).catch(() => []),
  ])
  const directoryHits = searchDirectory(q)
  // Directory first, then anything people here follow that the directory lacks.
  const seen = new Set(directoryHits.map((s) => s.value))
  return [...directoryHits, ...instance.filter((s) => !seen.has(s.value)), ...bluesky]
}
