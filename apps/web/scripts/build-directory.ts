import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { discoverFeedUrl, fetchRss } from '@/lib/feeds/rss'
import type { DirectoryEntry } from '@/lib/directory'

// Rebuilds src/lib/directory/feeds.json from scripts/directory-candidates.json.
// Every candidate is resolved and fetched; only feeds that respond with items
// published in the last year make it into the directory.
//   npm run build:directory -w @skuldr/web

type Candidate = { title: string; url: string; category: string }

const root = process.cwd()
const candidates: Candidate[] = JSON.parse(
  await readFile(path.join(root, 'scripts/directory-candidates.json'), 'utf8'),
)
const yearAgo = Date.now() - 365 * 86400_000

async function verify(c: Candidate): Promise<DirectoryEntry> {
  let feedUrl = c.url
  let feed = await fetchRss(feedUrl).catch(() => null)
  if (!feed || feed === 'not-modified') {
    feedUrl = await discoverFeedUrl(c.url)
    feed = await fetchRss(feedUrl)
  }
  if (feed === 'not-modified') throw new Error('unexpected 304')
  const newest = Math.max(...feed.items.map((i) => i.publishedAt.getTime()))
  if (!feed.items.length) throw new Error('no items')
  if (newest < yearAgo)
    throw new Error(`stale (newest ${new Date(newest).toISOString().slice(0, 10)})`)
  return { title: c.title, feedUrl, siteUrl: feed.siteUrl, category: c.category }
}

const kept: DirectoryEntry[] = []
const dropped: string[] = []
const queue = [...candidates]
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        kept.push(await verify(c))
      } catch (err) {
        dropped.push(`${c.title}: ${err instanceof Error ? err.message : err}`)
      }
    }
  }),
)

const sorted = kept.toSorted(
  (a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title),
)
await writeFile(
  path.join(root, 'src/lib/directory/feeds.json'),
  JSON.stringify(sorted, null, 2) + '\n',
)
console.log(`kept ${kept.length}/${candidates.length}`)
for (const d of dropped.toSorted()) console.log(`  dropped ${d}`)
