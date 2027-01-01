import { AtpAgent, type AppBskyFeedDefs } from '@atproto/api'
import { isSensitive, isUnsuggestable, readEmbed, type EmbedView, type Label } from './embed'
import type { FetchedFeed, FetchedItem } from './types'

// Public Bluesky AppView: unauthenticated reads of public accounts. All
// AT Protocol network access for feeds goes through this module so protocol
// changes stay contained.
export const publicAgent = new AtpAgent({ service: 'https://public.api.bsky.app' })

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

export type Person = {
  did: string
  handle: string
  name: string
  avatar: string | null
  bio: string | null
}

type ProfileView = {
  did: string
  handle: string
  displayName?: string
  avatar?: string
  description?: string
  labels?: Label[]
}

const toPerson = (p: ProfileView): Person => ({
  did: p.did,
  handle: p.handle,
  name: nameOf(p),
  avatar: avatarOf(p),
  bio: p.description?.replace(/\s+/g, ' ').trim().slice(0, 200) || null,
})

// Someone is waiting for the page, so give up rather than hang.
export const soon = () => ({ signal: AbortSignal.timeout(8000) })

export async function searchPeople(q: string): Promise<Person[]> {
  const { data } = await publicAgent.app.bsky.actor.searchActors({ q, limit: 25 }, soon())
  return data.actors.map(toPerson)
}

/** Fewest followers an account needs to be suggested; most throwaway spam accounts have fewer. */
const MIN_FOLLOWERS = 100

/** Accounts Bluesky considers like this one, without tiny ones and those it labels adult or spam. */
export async function getSimilarAccounts(did: string): Promise<Person[]> {
  const { data } = await publicAgent.app.bsky.graph.getSuggestedFollowsByActor(
    { actor: did },
    soon(),
  )
  const actors = data.suggestions
    .filter((p) => !isUnsuggestable(p.labels))
    .map((p) => p.did)
    .slice(0, 25)
  if (!actors.length) return []
  // Suggestions come without follower counts; full profiles have them.
  const { data: full } = await publicAgent.getProfiles({ actors }, soon())
  return full.profiles.filter((p) => (p.followersCount ?? 0) >= MIN_FOLLOWERS).map(toPerson)
}

/** Who an account follows, newest first, up to 1,000. */
export async function getBskyFollows(did: string): Promise<Person[]> {
  const people: Person[] = []
  let cursor: string | undefined
  do {
    const { data } = await publicAgent.app.bsky.graph.getFollows(
      { actor: did, limit: 100, cursor },
      soon(),
    )
    people.push(...data.follows.map(toPerson))
    cursor = data.cursor
  } while (cursor && people.length < 1000)
  return people
}

/** A post as it's kept and shown here. */
export function readPost(post: AppBskyFeedDefs.PostView): FetchedItem {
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
  const { images, imageUrl, link } = readEmbed(
    post.embed as EmbedView | undefined,
    // An account can be labelled as a whole, not only post by post.
    [...(post.labels ?? []), ...(post.author.labels ?? [])],
  )
  return {
    guid: post.uri,
    kind: 'post',
    title: null,
    url: `https://bsky.app/profile/${post.author.handle}/post/${post.uri.split('/').pop()}`,
    author: nameOf(post.author),
    summary: record.text || link?.title || null,
    imageUrl,
    images,
    link,
    categories: [...new Set(hashtags)].slice(0, 30),
    publishedAt: new Date(record.createdAt ?? post.indexedAt),
  }
}

export const nameOf = (p: ProfileView) => p.displayName?.trim() || `@${p.handle}`

/** Someone's photo, unless their account is labelled sensitive. */
export const avatarOf = (p: ProfileView) => (isSensitive(p.labels) ? null : (p.avatar ?? null))

export async function fetchBskyAuthor(did: string): Promise<FetchedFeed> {
  const [{ data: profile }, { data: feed }] = await Promise.all([
    publicAgent.getProfile({ actor: did }),
    publicAgent.getAuthorFeed({ actor: did, limit: 40, filter: 'posts_no_replies' }),
  ])
  return {
    title: nameOf(profile),
    siteUrl: `https://bsky.app/profile/${profile.handle}`,
    handle: profile.handle,
    avatar: avatarOf(profile),
    // Without reposts; they belong to someone else's feed.
    items: feed.feed.filter((f) => !f.reason).map((f) => readPost(f.post)),
  }
}
