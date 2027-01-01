'use client'

import { useState, useTransition } from 'react'
import { likeAction } from '@/app/actions'
import { Icon } from './icons'

type Like = { likeUri: string | null; count: number }

// Likes given since the page was loaded. Going back to the feed shows it as it was fetched, and
// Bluesky takes a moment to count a like, so both would otherwise forget them.
const given = new Map<string, Like>()

export function LikeButton({ uri, name, ...initial }: Like & { uri: string; name: string }) {
  const [like, setLike] = useState<Like>(() => given.get(uri) ?? initial)
  const [liked, setLiked] = useState(like.likeUri !== null)
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()

  // Shown at once; `like` is what Bluesky last confirmed.
  const count = like.count + Number(liked) - Number(like.likeUri !== null)

  function toggle() {
    if (pending) return
    const was = like
    setLiked(!liked)
    setError(undefined)
    start(async () => {
      const result = await likeAction(uri, was.likeUri).catch(() => ({
        error: 'Couldn’t reach Skuldr. Try again in a moment.',
      }))
      if ('error' in result) {
        setLiked(was.likeUri !== null)
        setError(result.error)
        return
      }
      const now = {
        likeUri: result.likeUri,
        count: was.count + Number(result.likeUri !== null) - Number(was.likeUri !== null),
      }
      given.set(uri, now)
      setLike(now)
      setLiked(now.likeUri !== null)
    })
  }

  return (
    <>
      <button
        type="button"
        className={`action like ${liked ? 'on' : ''}`}
        aria-pressed={liked}
        aria-label={`Like ${name}’s post, ${count} ${count === 1 ? 'like' : 'likes'}`}
        onClick={toggle}
      >
        <Icon name="heart" size={19} />
        {count > 0 && count.toLocaleString('en')}
      </button>
      {error && (
        <span className="error small action-error" role="alert">
          {error}
        </span>
      )}
    </>
  )
}
