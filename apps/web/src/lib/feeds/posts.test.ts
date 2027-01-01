import type { Agent, AppBskyFeedDefs } from '@atproto/api'
import { describe, expect, it, vi } from 'vitest'
import { postPath, postUriFrom } from '../post-uri'
import type { ContentFilter } from './filters'
import { getLiveStates, likePost, readThread, replyToPost, unlikePost } from './posts'

const me = 'did:plc:me'
const uriOf = (who: string, key = '1') => `at://did:plc:${who}/app.bsky.feed.post/${key}`

function postView(who: string, key = '1', more: object = {}) {
  return {
    uri: uriOf(who, key),
    cid: `cid-${who}-${key}`,
    author: { did: `did:plc:${who}`, handle: `${who}.test`, avatar: `${who}.jpg` },
    record: { text: `from ${who}`, createdAt: `2026-01-0${key}T00:00:00Z` },
    indexedAt: `2026-01-0${key}T00:00:00Z`,
    likeCount: 2,
    replyCount: 1,
    ...more,
  } as AppBskyFeedDefs.PostView
}

/** Bluesky, with these posts on it. */
function fakeAgent(posts: AppBskyFeedDefs.PostView[]) {
  const getPosts = vi.fn(({ uris }: { uris: string[] }) =>
    Promise.resolve({ data: { posts: posts.filter((p) => uris.includes(p.uri)) } }),
  )
  const fake = {
    app: { bsky: { feed: { getPosts } } },
    like: vi.fn(() => Promise.resolve({ uri: `at://${me}/app.bsky.feed.like/1`, cid: 'c' })),
    deleteLike: vi.fn(() => Promise.resolve()),
    post: vi.fn((record: { reply?: unknown }) => {
      posts.push(postView('me', '9', { record }))
      return Promise.resolve({ uri: uriOf('me', '9'), cid: 'cid-me-9' })
    }),
  }
  return { fake, getPosts, agent: fake as unknown as Agent }
}

describe('post addresses', () => {
  it('go to a page here and back', () => {
    const uri = uriOf('friend', '3n25midjy722x')
    const [, , did, rkey] = postPath(uri).split('/')
    expect(postUriFrom(did, rkey)).toBe(uri)
  })

  it('turn away anything that is not a post', () => {
    expect(postUriFrom('nonsense', '1')).toBeNull()
    expect(postUriFrom('did:plc:a', '1/../2')).toBeNull()
    expect(postUriFrom('%', '1')).toBeNull()
    expect(postPath('https://example.com')).toBe('/')
  })
})

describe('getLiveStates', () => {
  it('asks for 25 posts at a time, and does without an answer that fails', async () => {
    const posts = Array.from({ length: 30 }, (_, i) => postView('a', String(i)))
    const { agent, getPosts } = fakeAgent(posts)
    getPosts.mockRejectedValueOnce(new Error('down'))
    const live = await getLiveStates(
      agent,
      posts.map((p) => p.uri),
    )
    expect(getPosts.mock.calls.map(([q]) => q.uris.length)).toEqual([25, 5])
    expect(live.size).toBe(5)
  })

  it('knows what the viewer liked and may reply to', async () => {
    const { agent } = fakeAgent([
      postView('a', '1', { viewer: { like: 'L', replyDisabled: true } }),
    ])
    expect((await getLiveStates(agent, [uriOf('a')])).get(uriOf('a'))).toEqual({
      likeCount: 2,
      replyCount: 1,
      likeUri: 'L',
      canReply: false,
    })
  })
})

describe('liking', () => {
  it('likes a post once', async () => {
    const { agent, fake } = fakeAgent([
      postView('a'),
      postView('b', '1', { viewer: { like: 'L' } }),
    ])
    await likePost(agent, uriOf('a'))
    expect(fake.like).toHaveBeenCalledWith(uriOf('a'), 'cid-a-1')
    expect(await likePost(agent, uriOf('b'))).toBe('L')
    expect(fake.like).toHaveBeenCalledOnce()
    await expect(likePost(agent, uriOf('gone'))).rejects.toThrow('no longer there')
  })

  it('takes back only your own like', async () => {
    const { agent, fake } = fakeAgent([])
    await expect(unlikePost(agent, me, 'at://did:plc:b/app.bsky.feed.like/1')).rejects.toThrow()
    await expect(unlikePost(agent, me, uriOf('me'))).rejects.toThrow()
    expect(fake.deleteLike).not.toHaveBeenCalled()
    await unlikePost(agent, me, `at://${me}/app.bsky.feed.like/1`)
    expect(fake.deleteLike).toHaveBeenCalledOnce()
  })
})

describe('replyToPost', () => {
  it('answers the post, in the conversation it belongs to', async () => {
    const root = { uri: uriOf('root'), cid: 'cid-root' }
    const { agent, fake } = fakeAgent([
      postView('a'),
      postView('b', '1', { record: { text: '', reply: { root, parent: root } } }),
    ])
    const a = { uri: uriOf('a'), cid: 'cid-a-1' }
    await replyToPost(agent, a.uri, '  hello https://example.com ')
    expect(fake.post).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'hello https://example.com', reply: { root: a, parent: a } }),
    )
    const sent = fake.post.mock.lastCall![0] as { facets?: unknown[] }
    expect(sent.facets).toHaveLength(1)

    await replyToPost(agent, uriOf('b'), 'hi')
    expect(fake.post).toHaveBeenLastCalledWith(
      expect.objectContaining({ reply: { root, parent: { uri: uriOf('b'), cid: 'cid-b-1' } } }),
    )
  })

  it('sends nothing empty, too long, or not allowed', async () => {
    const { agent, fake } = fakeAgent([
      postView('a'),
      postView('shut', '1', { viewer: { replyDisabled: true } }),
    ])
    await expect(replyToPost(agent, uriOf('a'), '  ')).rejects.toThrow('Write something')
    await expect(replyToPost(agent, uriOf('a'), 'x'.repeat(301))).rejects.toThrow('300')
    await expect(replyToPost(agent, uriOf('shut'), 'hi')).rejects.toThrow('can’t reply')
    expect(fake.post).not.toHaveBeenCalled()
    const family = '👩‍👩‍👧' // One character, as people count them, but 18 bytes.
    await expect(replyToPost(agent, uriOf('a'), family.repeat(300))).rejects.toThrow('too long')
    expect(fake.post).not.toHaveBeenCalled()
    await replyToPost(agent, uriOf('a'), family.repeat(150))
    expect(fake.post).toHaveBeenCalledOnce()
  })
})

const view = (post: AppBskyFeedDefs.PostView, more: object = {}) =>
  ({
    $type: 'app.bsky.feed.defs#threadViewPost',
    post,
    ...more,
  }) as AppBskyFeedDefs.ThreadViewPost
const filter = (f: Partial<ContentFilter>) =>
  ({ field: 'any', op: 'not_contains', caseSensitive: false, ...f }) as ContentFilter

describe('readThread', () => {
  it('puts the conversation in order, the author carrying on first', () => {
    const thread = readThread(
      view(postView('a', '3'), {
        parent: view(postView('b', '2'), { parent: view(postView('c', '1')) }),
        replies: [view(postView('d', '5')), view(postView('a', '6')), view(postView('b', '4'))],
      }),
      [],
    )
    expect(thread.parents.map((p) => p.post.uri)).toEqual([uriOf('c', '1'), uriOf('b', '2')])
    expect(thread.main.post.avatar).toBe('a.jpg')
    expect(thread.main.replies.map((r) => r.post.uri)).toEqual([
      uriOf('a', '6'),
      uriOf('b', '4'),
      uriOf('d', '5'),
    ])
  })

  it('leaves out spam, muted people, missing posts and what filters hide', () => {
    const muted = { did: 'did:plc:m', handle: 'm.test', viewer: { muted: true } }
    const thread = readThread(
      view(postView('a'), {
        replies: [
          view(postView('ok', '2')),
          view(postView('spam', '3', { labels: [{ val: 'spam' }] })),
          view(postView('m', '4', { author: muted })),
          view(postView('rude', '5')),
          { $type: 'app.bsky.feed.defs#notFoundPost', uri: 'x', notFound: true },
        ],
      }),
      // The last two are for one tag, and keep rather than hide, so neither counts here.
      [
        filter({ value: 'RUDE' }),
        filter({ value: 'ok', scopeTag: 'News' }),
        filter({ value: 'x', op: 'contains' }),
      ],
    )
    expect(thread.main.replies.map((r) => r.post.name)).toEqual(['@ok.test'])
  })
})
