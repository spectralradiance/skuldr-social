'use client'

import { useActionState, useRef, useState } from 'react'
import { addSourceAction, importOpmlAction, type ActionState } from '../actions'
import { SourceSearch } from './source-search'

function Status({ state }: { state: ActionState }) {
  return (
    <>
      {state.ok && <p className="ok small">{state.ok}</p>}
      {state.error && <p className="error small">{state.error}</p>}
    </>
  )
}

export function AddSourceForm() {
  const [state, action, pending] = useActionState(addSourceAction, {})
  const tagsRef = useRef<HTMLInputElement>(null)
  // Remount the search box after each successful add so it starts empty. Counted while
  // rendering, against the last state seen, rather than in an effect that renders twice.
  const [added, setAdded] = useState(0)
  const [seen, setSeen] = useState(state)
  if (state !== seen) {
    setSeen(state)
    if (state.ok) setAdded(added + 1)
  }

  return (
    <form action={action} className="stack">
      <div className="row">
        <div className="grow">
          <label htmlFor="source">
            Find a source, or paste a website, feed URL, or Bluesky handle
          </label>
          <SourceSearch key={added} onPicked={() => tagsRef.current?.focus()} />
        </div>
        <div style={{ width: 220 }}>
          <label htmlFor="tags">Tags (comma-separated)</label>
          <input ref={tagsRef} id="tags" name="tags" type="text" placeholder="Animals, News" />
        </div>
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Adding…' : 'Add'}
        </button>
      </div>
      <Status state={state} />
    </form>
  )
}

export function ImportOpmlForm() {
  const [state, action, pending] = useActionState(importOpmlAction, {})
  return (
    <form action={action} className="stack">
      <div className="row">
        <div className="grow">
          <label htmlFor="opml">Import subscriptions from another reader (OPML)</label>
          <input
            id="opml"
            name="opml"
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            required
          />
        </div>
        <button type="submit" disabled={pending}>
          {pending ? 'Importing…' : 'Import'}
        </button>
      </div>
      <Status state={state} />
    </form>
  )
}
