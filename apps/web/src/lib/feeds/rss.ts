import Parser from 'rss-parser'
import { safeFetch } from './safe-fetch'
import { firstImage, httpUrl, toPlainText } from './text'
import type { FetchedFeed, FetchedItem } from './types'

type MediaNode = { $?: { url?: string; medium?: string; type?: string } }
type CustomItem = {
  mediaGroup?: { 'media:thumbnail'?: MediaNode[]; 'media:description'?: string[] }
  mediaThumbnail?: MediaNode
  mediaContent?: MediaNode
  contentEncoded?: string
  rawCategory?: CategoryNode[]
}

// RSS: "News" or { _: "News", $: { domain } }. Atom: { $: { term, label } }.
type CategoryNode = string | { _?: string; $?: { term?: string; label?: string } }

const parser = new Parser<Record<string, unknown>, CustomItem>({
  customFields: {
    item: [
      ['media:group', 'mediaGroup'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['media:content', 'mediaContent'],
      ['content:encoded', 'contentEncoded'],
      // rss-parser only maps RSS categories; this also catches Atom's.
      ['category', 'rawCategory', { keepArray: true }],
    ],
  },
})

// The XML parser yields a string, an { _: text, $: attrs } object, or an
// attribute-only object for empty elements. Never String() these blindly.
function text(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() || null
  if (v && typeof v === 'object' && '_' in v && typeof v._ === 'string') return v._.trim() || null
  return null
}

export function normalizeCategories(nodes: CategoryNode[] | undefined): string[] {
  const out = new Set<string>()
  for (const node of nodes ?? []) {
    const raw = typeof node === 'string' ? node : (node._ ?? node.$?.label ?? node.$?.term)
    const value = toPlainText(raw, 100)
    if (value) out.add(value)
  }
  return [...out].slice(0, 30)
}

const FEED_TYPES = /(rss|atom|xml)/i

function looksLikeFeed(body: string) {
  const head = body.slice(0, 2000).toLowerCase()
  return head.includes('<rss') || head.includes('<feed') || head.includes('<rdf:rdf')
}

/**
 * Turn whatever the user pasted (a feed URL, a Substack, a YouTube channel,
 * a Mastodon profile, a news homepage) into a feed URL.
 */
export async function discoverFeedUrl(input: string): Promise<string> {
  const res = await safeFetch(input, {
    accept: 'application/rss+xml, application/atom+xml, text/html;q=0.8, */*;q=0.5',
  })
  if (res.status >= 400) throw new Error(`The site returned HTTP ${res.status}`)
  if (looksLikeFeed(res.body)) return res.url

  for (const tag of res.body.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = tag.match(/rel=["']([^"']+)["']/i)?.[1] ?? ''
    const type = tag.match(/type=["']([^"']+)["']/i)?.[1] ?? ''
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1]
    if (href && /alternate/i.test(rel) && FEED_TYPES.test(type)) {
      return new URL(href.replace(/&amp;/g, '&'), res.url).toString()
    }
  }

  // Common conventions when the page doesn't advertise a feed.
  for (const guess of ['/feed', '/rss', '/feed.xml', '/atom.xml', '/index.xml']) {
    const candidate = new URL(guess, res.url).toString()
    try {
      const r = await safeFetch(candidate)
      if (r.status < 400 && looksLikeFeed(r.body)) return r.url
    } catch {
      // try the next one
    }
  }
  throw new Error('No RSS or Atom feed found at that address')
}

export async function fetchRss(
  url: string,
  cache: { etag?: string | null; lastModified?: string | null } = {},
): Promise<FetchedFeed | 'not-modified'> {
  const headers: Record<string, string> = {
    accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5',
  }
  if (cache.etag) headers['if-none-match'] = cache.etag
  if (cache.lastModified) headers['if-modified-since'] = cache.lastModified

  const res = await safeFetch(url, headers)
  if (res.status === 304) return 'not-modified'
  if (res.status >= 400) throw new Error(`HTTP ${res.status}`)

  // Many feeds contain bare "&" (e.g. in URLs), which strict XML rejects.
  const feed = await parser
    .parseString(res.body)
    .catch(() =>
      parser.parseString(res.body.replace(/&(?!#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, '&amp;')),
    )
  const isYouTube = /youtube\.com/.test(url)

  const items: FetchedItem[] = feed.items.slice(0, 100).flatMap((it): FetchedItem[] => {
    const link = httpUrl(text(it.link))
    const guid = text(it.guid) || text((it as { id?: unknown }).id) || link || text(it.title)
    if (!guid) return []
    const html = it.contentEncoded || it.content || it.summary || ''
    const image =
      httpUrl(it.mediaGroup?.['media:thumbnail']?.[0]?.$?.url) ||
      httpUrl(it.mediaThumbnail?.$?.url) ||
      (it.mediaContent?.$?.medium === 'image' || it.mediaContent?.$?.type?.startsWith('image/')
        ? httpUrl(it.mediaContent.$.url)
        : null) ||
      (it.enclosure?.type?.startsWith('image/') ? httpUrl(it.enclosure.url) : null) ||
      firstImage(html)
    const published = new Date(it.isoDate || it.pubDate || Date.now())
    return [
      {
        guid,
        kind: isYouTube ? 'video' : 'article',
        title: toPlainText(text(it.title), 300),
        url: link,
        author: text(it.creator) || text((it as { author?: unknown }).author),
        summary:
          toPlainText(it.contentSnippet || html) ??
          toPlainText(it.mediaGroup?.['media:description']?.[0]),
        imageUrl: image,
        images: [],
        categories: normalizeCategories(
          it.rawCategory ?? (it.categories as CategoryNode[] | undefined),
        ),
        publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
      },
    ]
  })

  return {
    title: toPlainText(feed.title, 200),
    siteUrl: httpUrl(feed.link),
    items,
    etag: res.headers.get('etag'),
    lastModified: res.headers.get('last-modified'),
  }
}
