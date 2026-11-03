'use client'

import { useActionState } from 'react'
import { addSourceAction, importOpmlAction, type ActionState } from '../actions'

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
  return (
    <form action={action} className="stack">
      <div className="row">
        <div className="grow">
          <label htmlFor="source">Website, feed URL, or Bluesky handle</label>
          <input
            id="source"
            name="source"
            type="text"
            placeholder="example.substack.com · youtube.com/@channel · @alice.bsky.social"
            required
          />
        </div>
        <div style={{ width: 220 }}>
          <label htmlFor="tags">Tags (comma-separated)</label>
          <input id="tags" name="tags" type="text" placeholder="Animals, News" />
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
          <input id="opml" name="opml" type="file" accept=".opml,.xml,text/xml,application/xml" required />
        </div>
        <button type="submit" disabled={pending}>
          {pending ? 'Importing…' : 'Import'}
        </button>
      </div>
      <Status state={state} />
    </form>
  )
}
