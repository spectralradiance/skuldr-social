import { setTimeout as sleep } from 'node:timers/promises'
import { AppBskyFeedDefs, RichText, type Agent } from '@atproto/api'
import type { PostImage, PostLink } from '@/db/schema'
import { isPostUri, MAX_POST_LENGTH } from '../post-uri'
import { avatarOf, nameOf, readPost, soon } from './bsky'
import { isHidden } from './embed'
import type { ContentFilter } from './filters'

/** What a post needs to be shown, in the feed or in a conversation. */
export type PostData = {
  uri: string
  url: string | null
  name: string
  handle: string | null
  avatar: string | null
  summary: string | null
  imageUrl: string | null
  images: PostImage[]
  link: PostLink | null
  categories: string[]
  publishedAt: Date
}

/** The parts of a post that change, and what the person looking has done. */
export type LiveState = {
  likeCount: number
  replyCount: number
  /** The viewer's own like record, if they like the post. */
  likeUri: string | null
  canReply: boolean
}

const toLive = (post: AppBskyFeedDefs.PostView): LiveState => ({
  likeCount: post.likeCount ?? 0,
  replyCount: post.replyCount ?? 0,
  likeUri: post.viewer?.like ?? null,
  canReply: !post.viewer?.replyDisabled,
})

/** How many posts Bluesky looks up at once. */
const BATCH = 25

/** Likes and replies as they are now. Posts Bluesky doesn't answer for are left out. */
export async function getLiveStates(agent: Agent, uris: string[]) {
  const posts = uris.filter(isPostUri)
  const batches = Array.from({ length: Math.ceil(posts.length / BATCH) }, (_, i) =>
    posts.slice(i * BATCH, (i + 1) * BATCH),
  )
  const answers = await Promise.allSettled(
    batches.map((batch) => agent.app.bsky.feed.getPosts({ uris: batch }, soon())),
  )
  return new Map(
    answers
      .flatMap((a) => (a.status === 'fulfilled' ? a.value.data.posts : []))
      .map((p) => [p.uri, toLive(p)] as const),
  )
}

async function findPost(agent: Agent, uri: string) {
  const { data } = await agent.app.bsky.feed.getPosts({ uris: [uri] }, soon())
  return data.posts[0]
}

/** Something to tell the person, rather than a fault. */
export class PostError extends Error {}

/** Like a post, giving the like's own address. Liking twice gives the first like. */
export async function likePost(agent: Agent, uri: string) {
  const post = await findPost(agent, uri)
  if (!post) throw new PostError('That post is no longer there.')
  return post.viewer?.like ?? (await agent.like(post.uri, post.cid)).uri
}

export async function unlikePost(agent: Agent, did: string, likeUri: string) {
  if (!likeUri.startsWith(`at://${did}/app.bsky.feed.like/`)) {
    throw new PostError('That isn’t your like.')
  }
  await agent.deleteLike(likeUri)
}

type Ref = { uri: string; cid: string }

export async function replyToPost(agent: Agent, uri: string, rawText: string) {
  const richText = new RichText({ text: rawText.trim() }, { cleanNewlines: true })
  if (!richText.text) throw new PostError('Write something first.')
  if (richText.graphemeLength > MAX_POST_LENGTH) {
    throw new PostError(`Keep it to ${MAX_POST_LENGTH} characters.`)
  }
  // Bluesky also limits the size underneath, which only long runs of joined emoji reach.
  if (richText.length > 3000) throw new PostError('That’s too long for Bluesky. Try fewer emoji.')

  const post = await findPost(agent, uri)
  if (!post) throw new PostError('That post is no longer there.')
  if (post.viewer?.replyDisabled) throw new PostError('You can’t reply to this post.')

  // Turns mentions, links and hashtags into real ones.
  await richText.detectFacets(agent)
  const parent: Ref = { uri: post.uri, cid: post.cid }
  const root = (post.record as { reply?: { root: Ref } }).reply?.root ?? parent
  const reply = await agent.post({
    text: richText.text,
    facets: richText.facets,
    reply: { root: { uri: root.uri, cid: root.cid }, parent },
  })
  await untilShown(agent, reply.uri)
  return reply.uri
}

/** Bluesky takes a moment to show a new post. Wait a little, so the page has it on reload. */
async function untilShown(agent: Agent, uri: string) {
  for (let tries = 0; tries < 6; tries++) {
    if (await findPost(agent, uri).catch(() => undefined)) return
    await sleep(400)
  }
}

export type ThreadPost = { post: PostData; live: LiveState; replies: ThreadPost[] }

export type Thread = {
  /** What the post answers, from the start of the conversation down. */
  parents: ThreadPost[]
  main: ThreadPost
}

function toThreadPost(view: AppBskyFeedDefs.ThreadViewPost): ThreadPost {
  const { post } = view
  const { guid, url, summary, imageUrl, images, link, categories, publishedAt } = readPost(post)
  return {
    post: {
      uri: guid,
      url,
      name: nameOf(post.author),
      handle: post.author.handle,
      avatar: avatarOf(post.author),
      summary,
      imageUrl,
      images,
      link,
      categories,
      publishedAt,
    },
    live: toLive(post),
    replies: [],
  }
}

/**
 * Whether the viewer's "does not contain" filters let a reply through. Only those for everyone
 * count: the rest are about people in the feed, and "contains" would empty most conversations.
 */
export function passesFilters(post: PostData, filters: ContentFilter[]) {
  return filters
    .filter((f) => f.op === 'not_contains' && f.scopeTag == null && f.scopeSubscriptionId == null)
    .every((f) => {
      const fields = {
        summary: [post.summary ?? ''],
        author: [post.name],
        category: post.categories,
      }
      const texts = f.field === 'any' ? Object.values(fields).flat() : (fields[f.field] ?? [])
      const fold = (s: string) => (f.caseSensitive ? s : s.toLowerCase())
      return !texts.some((t) => fold(t).includes(fold(f.value)))
    })
}

/** The author carrying on first, then everyone else in the order they wrote. */
function readReplies(
  view: AppBskyFeedDefs.ThreadViewPost,
  author: string,
  filters: ContentFilter[],
): ThreadPost[] {
  return (view.replies ?? [])
    .filter((r) => AppBskyFeedDefs.isThreadViewPost(r))
    .filter(({ post }) => {
      const { muted, blockedBy, blocking } = post.author.viewer ?? {}
      return !(
        muted ||
        blockedBy ||
        blocking ||
        isHidden([...(post.labels ?? []), ...(post.author.labels ?? [])])
      )
    })
    .map((r) => ({
      did: r.post.author.did,
      reply: { ...toThreadPost(r), replies: readReplies(r, author, filters) },
    }))
    .filter(({ reply }) => passesFilters(reply.post, filters))
    .toSorted(
      (a, b) =>
        Number(b.did === author) - Number(a.did === author) ||
        a.reply.post.publishedAt.getTime() - b.reply.post.publishedAt.getTime(),
    )
    .map(({ reply }) => reply)
}

export function readThread(view: AppBskyFeedDefs.ThreadViewPost, filters: ContentFilter[]): Thread {
  const parents: ThreadPost[] = []
  for (
    let up = view.parent;
    AppBskyFeedDefs.isThreadViewPost(up);
    up = (up as AppBskyFeedDefs.ThreadViewPost).parent
  ) {
    parents.unshift(toThreadPost(up))
  }
  return {
    parents,
    main: { ...toThreadPost(view), replies: readReplies(view, view.post.author.did, filters) },
  }
}

/** A post with what it answers and its replies, or null if it's gone or not for the viewer. */
export async function getThread(
  agent: Agent,
  uri: string,
  filters: ContentFilter[],
): Promise<Thread | null> {
  const { data } = await agent.app.bsky.feed.getPostThread(
    { uri, depth: 3, parentHeight: 20 },
    soon(),
  )
  return AppBskyFeedDefs.isThreadViewPost(data.thread) ? readThread(data.thread, filters) : null
}
