import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Icon } from '@/components/icons'
import { Post } from '@/components/post'
import { ReplyForm } from '@/components/reply-form'
import { getUserAgent } from '@/lib/agent'
import { publicAgent } from '@/lib/feeds/bsky'
import { listFilters } from '@/lib/feeds/filters'
import { getThread, type ThreadPost } from '@/lib/feeds/posts'
import { postPath, postUriFrom } from '@/lib/post-uri'
import { requireUser } from '@/lib/session'

function Replies({ replies }: { replies: ThreadPost[] }) {
  return (
    <ul className="replies">
      {replies.map((r) => (
        <li key={r.post.uri}>
          <Post post={r.post} live={r.live} />
          {r.replies.length > 0 ? (
            <Replies replies={r.replies} />
          ) : (
            r.live.replyCount > 0 && (
              <Link className="small more-replies" href={`${postPath(r.post.uri)}#post`}>
                See the replies to this
              </Link>
            )
          )}
        </li>
      ))}
    </ul>
  )
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ did: string; rkey: string }>
}) {
  const user = await requireUser()
  const { did, rkey } = await params
  const uri = postUriFrom(did, rkey)
  if (!uri) notFound()

  const [agent, filters] = await Promise.all([
    getUserAgent(user.did),
    listFilters(user.did, { enabledOnly: true }),
  ])
  const thread = await getThread(agent ?? publicAgent, uri, filters).catch(() => null)

  return (
    <div className="feed feed-timeline">
      <div className="feed-bar">
        <Link className="back" href="/">
          <Icon name="back" /> Feed
        </Link>
      </div>
      {thread ? (
        <>
          {thread.parents.length > 0 && (
            <div className="parents">
              {thread.parents.map((p) => (
                <Post key={p.post.uri} post={p.post} live={p.live} />
              ))}
            </div>
          )}
          <Post post={thread.main.post} live={thread.main.live} main />
          {thread.main.live.canReply ? (
            <ReplyForm
              key={uri}
              uri={uri}
              name={thread.main.post.name}
              me={user.handle ? `@${user.handle}` : user.did}
            />
          ) : (
            <p className="card small muted">
              The author has limited who can reply, and you aren’t among them.
            </p>
          )}
          <Replies replies={thread.main.replies} />
        </>
      ) : (
        <div className="empty card">
          <p>
            This post couldn’t be loaded. It may have been deleted, or Bluesky isn’t answering right
            now.
          </p>
        </div>
      )}
    </div>
  )
}
