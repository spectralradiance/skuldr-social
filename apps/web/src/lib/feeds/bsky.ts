import { AtpAgent } from '@atproto/api'
import type { FetchedFeed, FetchedItem } from './types'

// Public Bluesky AppView: unauthenticated reads of public accounts. All
// AT Protocol network access for feeds goes through this module so protocol
// changes stay contained.
const publicAgent = new AtpAgent({ service: 'https://public.api.bsky.app' })

export async function resolveBskyAccount(actor: string) {
  const { data } = await publicAgent.getProfile({ actor })
  return { did: data.did, handle: data.handle, displayName: data.displayName ?? null }
}

export async function searchBskyAccounts(q: string, limit = 5) {
  const { data } = await publicAgent.app.bsky.actor.searchActorsTypeahead({ q, limit })
  return data.actors.map((a) => ({
    source: 'bluesky' as const,
    title: a.displayName || `@${a.handle}`,
    value: `@${a.handle}`,
    detail: `Bluesky · @${a.handle}`,
    avatar: a.avatar ?? null,
  }))
}

export async function fetchBskyAuthor(did: string): Promise<FetchedFeed> {
  const [{ data: profile }, { data: feed }] = await Promise.all([
    publicAgent.getProfile({ actor: did }),
    publicAgent.getAuthorFeed({ actor: did, limit: 40, filter: 'posts_no_replies' }),
  ])

  const items: FetchedItem[] = []
  for (const { post, reason } of feed.feed) {
    if (reason) continue // skip reposts; they belong to someone else's feed
    const record = post.record as {
      text?: string
      createdAt?: string
      tags?: string[]
      facets?: { features: { $type: string; tag?: string }[] }[]
    }
    const hashtags = [
      ...(record.tags ?? []),
      ...(record.facets ?? []).flatMap((f) => f.features.flatMap((ft) => (ft.tag ? [ft.tag] : []))),
    ]
    const rkey = post.uri.split('/').pop()
    const embed = post.embed as
      | {
          images?: { thumb: string }[]
          external?: { thumb?: string; title?: string }
          thumbnail?: string
        }
      | undefined
    items.push({
      guid: post.uri,
      kind: 'post',
      title: null,
      url: `https://bsky.app/profile/${post.author.handle}/post/${rkey}`,
      author: post.author.displayName || `@${post.author.handle}`,
      summary: record.text || embed?.external?.title || null,
      imageUrl: embed?.images?.[0]?.thumb ?? embed?.thumbnail ?? embed?.external?.thumb ?? null,
      categories: [...new Set(hashtags)].slice(0, 30),
      publishedAt: new Date(record.createdAt ?? post.indexedAt),
    })
  }

  return {
    title: profile.displayName || `@${profile.handle}`,
    siteUrl: `https://bsky.app/profile/${profile.handle}`,
    items,
  }
}
