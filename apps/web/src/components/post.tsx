import Link from 'next/link'
import { Suspense } from 'react'
import type { LiveState, PostData } from '@/lib/feeds/posts'
import { postPath } from '@/lib/post-uri'
import { Avatar } from './avatar'
import { Icon } from './icons'
import { LikeButton } from './like-button'

export type LiveStates = Map<string, LiveState>

function timeAgo(d: Date) {
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
}

function Picture({ src, alt }: { src: string; alt: string }) {
  return (
    <img src={src} alt={alt} title={alt || undefined} loading="lazy" referrerPolicy="no-referrer" />
  )
}

/** A post's pictures, its video's still, or a card for the page it links to. */
function Media({ post }: { post: PostData }) {
  const { images, imageUrl, link, url } = post
  if (images.length > 0) {
    return (
      <div className="post-media" data-count={Math.min(images.length, 4)}>
        {images.map((image, i) => (
          // A post can have the same picture twice.
          <a key={`${i} ${image.full}`} href={image.full} target="_blank" rel="noopener noreferrer">
            <Picture src={image.thumb} alt={image.alt || 'Picture without a description'} />
          </a>
        ))}
      </div>
    )
  }
  if (link) {
    return (
      <a className="link-card" href={link.url} target="_blank" rel="noopener noreferrer">
        {imageUrl && <Picture src={imageUrl} alt="" />}
        <span className="link-text">
          <span className="small muted">{new URL(link.url).hostname.replace(/^www\./, '')}</span>
          <strong>{link.title}</strong>
          {link.description && link.description !== link.title && (
            <span className="small muted clamp-2">{link.description}</span>
          )}
        </span>
      </a>
    )
  }
  if (!imageUrl || !url) return null
  return (
    <div className="post-media" data-count={1}>
      <a href={url} target="_blank" rel="noopener noreferrer" className="video">
        <Picture src={imageUrl} alt="Play the video on Bluesky" />
        <span className="play">
          <Icon name="play" size={26} />
        </span>
      </a>
    </div>
  )
}

function Actions({ post, live }: { post: PostData; live?: LiveState }) {
  const replies = live?.replyCount ?? 0
  return (
    <div className="post-actions">
      <Link
        className="action"
        href={`${postPath(post.uri)}#post`}
        aria-label={`Reply to ${post.name}, ${replies} ${replies === 1 ? 'reply' : 'replies'}`}
      >
        <Icon name="reply" size={19} />
        {replies > 0 && replies.toLocaleString('en')}
      </Link>
      <LikeButton
        // Starts again once Bluesky has said whether it's liked.
        key={live ? 'live' : 'waiting'}
        uri={post.uri}
        name={post.name}
        likeUri={live?.likeUri ?? null}
        count={live?.likeCount ?? 0}
      />
      {post.url && (
        <a
          className="action end"
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View on Bluesky"
          title="View on Bluesky"
        >
          <Icon name="external" size={17} />
        </a>
      )}
    </div>
  )
}

async function LiveActions({ post, live }: { post: PostData; live: Promise<LiveStates> }) {
  return <Actions post={post} live={(await live).get(post.uri)} />
}

export function Post({
  post,
  live,
  main = false,
}: {
  post: PostData
  /** Likes and replies, or the promise of them: the post shows first and they fill in. */
  live: LiveState | Promise<LiveStates>
  /** The post a conversation page is about, which doesn't link to itself. */
  main?: boolean
}) {
  // The page opens at the post itself, below anything it answers.
  const path = `${postPath(post.uri)}#post`
  // A post that is only a link has the link's title as its text, already on the card.
  const text = post.summary === post.link?.title ? null : post.summary
  const time = <time dateTime={post.publishedAt.toISOString()}>{timeAgo(post.publishedAt)}</time>
  // Hashtags set apart from the text; the others can be read in it.
  const tags = post.categories.filter((c) => !text?.toLowerCase().includes(`#${c.toLowerCase()}`))
  return (
    <article id={main ? 'post' : undefined} className={`post ${main ? 'main' : ''}`}>
      <Avatar src={post.avatar} name={post.name} />
      <header className="post-head">
        {post.url ? (
          <a
            className="post-name"
            href={post.url.replace(/\/post\/.*$/, '')}
            target="_blank"
            rel="noopener noreferrer"
          >
            {post.name}
          </a>
        ) : (
          <span className="post-name">{post.name}</span>
        )}
        <span className="post-sub">
          {post.handle && <span className="post-handle">@{post.handle}</span>}
          {main ? time : <Link href={path}>{time}</Link>}
        </span>
      </header>
      {text &&
        (main ? (
          <p className="post-text">{text}</p>
        ) : (
          <p className="post-text">
            <Link href={path}>{text}</Link>
          </p>
        ))}
      <Media post={post} />
      {tags.length > 0 && (
        <p className="post-tags small muted">
          {tags
            .slice(0, 4)
            .map((t) => `#${t}`)
            .join(' ')}
        </p>
      )}
      {live instanceof Promise ? (
        <Suspense fallback={<Actions post={post} />}>
          <LiveActions post={post} live={live} />
        </Suspense>
      ) : (
        <Actions post={post} live={live} />
      )}
    </article>
  )
}
