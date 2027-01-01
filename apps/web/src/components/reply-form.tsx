'use client'

import { useState, useTransition } from 'react'
import { replyAction, type ActionState } from '@/app/actions'
import { MAX_POST_LENGTH } from '@/lib/post-uri'

const segmenter = new Intl.Segmenter()

export function ReplyForm({ uri, name, me }: { uri: string; name: string; me: string }) {
  const [text, setText] = useState('')
  const [state, setState] = useState<ActionState>({})
  const [pending, start] = useTransition()

  const left = MAX_POST_LENGTH - [...segmenter.segment(text.trim())].length
  const ready = text.trim() !== '' && left >= 0 && !pending

  function send() {
    if (!ready) return
    setState({})
    start(async () => {
      // Whatever goes wrong, the text stays.
      const result: ActionState = await replyAction(uri, text).catch(() => ({
        error: 'Couldn’t reach Skuldr. Your reply is still here; try again in a moment.',
      }))
      setState(result)
      if (result.ok) setText('')
    })
  }

  return (
    <form
      className="reply-form"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <label htmlFor="reply-text">Reply to {name}</label>
      <textarea
        id="reply-text"
        rows={3}
        value={text}
        readOnly={pending}
        aria-describedby="reply-note"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send()
        }}
      />
      <div className="reply-foot">
        <span id="reply-note" className="small muted">
          Posts publicly to Bluesky as {me}
        </span>
        {left <= 50 && (
          <span className={`small ${left < 0 ? 'error' : 'muted'}`}>
            {left < 0 ? `${-left} too many` : `${left} left`}
          </span>
        )}
        <button className="primary" type="submit" disabled={!ready}>
          {pending ? 'Posting…' : 'Reply'}
        </button>
      </div>
      <p className={`small ${state.error ? 'error' : 'ok'}`} role="status">
        {state.error ?? state.ok}
      </p>
    </form>
  )
}
