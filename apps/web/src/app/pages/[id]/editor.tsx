'use client'

import { useRef, useState, useTransition } from 'react'
import type { PageState } from '@/lib/pages'
import type { Page } from '@/lib/pages/store'
import {
  previewPageAction,
  publishPageAction,
  removePageAction,
  savePageAction,
  takeDownPageAction,
  type PageResult,
} from '../actions'

const STATES: Record<PageState, string> = {
  draft: 'This is a draft. Nobody can see it but you.',
  published: 'This is online, as it is here.',
  changed: 'This is online. What you’ve changed since isn’t, until you publish it again.',
}

export function PageEditor({
  page,
  words,
  state,
  liveUrl,
  sites,
  others,
  problem,
}: {
  page: Page
  words: number
  state: PageState
  liveUrl?: string
  sites: { id: string; name: string; before: string }[]
  /** For each site, files that would go online with it. */
  others: Record<string, string[]>
  problem?: string
}) {
  const form = useRef<HTMLFormElement>(null)
  const [siteId, setSiteId] = useState(page.site ?? sites[0]?.id ?? '')
  const [result, setResult] = useState<PageResult>({})
  const [doing, setDoing] = useState('')
  const [sure, setSure] = useState<'publish' | 'down' | 'remove'>()
  const [pending, start] = useTransition()
  const site = sites.find((s) => s.id === siteId)
  const also = others[siteId] ?? []

  function run(what: string, action: (id: string, fields: FormData) => Promise<PageResult>) {
    if (pending || !form.current?.reportValidity()) return
    const fields = new FormData(form.current)
    setSure(undefined)
    setResult({})
    setDoing(what)
    start(async () => {
      const done: PageResult = await action(page.id, fields).catch(() => ({
        error: 'Couldn’t reach Skuldr. Try again in a moment.',
      }))
      setResult(done)
      if (action === previewPageAction && done.url) window.open(done.url)
    })
  }

  return (
    <form
      ref={form}
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault()
        run('Saving…', savePageAction)
      }}
    >
      <p className="muted" style={{ margin: 0 }}>
        {STATES[state]}{' '}
        {liveUrl && (
          <a href={liveUrl} target="_blank" rel="noreferrer">
            See it
          </a>
        )}
      </p>
      <div>
        <label htmlFor="title">Title</label>
        <input id="title" name="title" type="text" defaultValue={page.title} required />
      </div>
      <div>
        <label htmlFor="summary">A line about it, for lists and search engines</label>
        <textarea id="summary" name="summary" rows={2} defaultValue={page.summary} />
      </div>
      <div className="row">
        <div className="grow">
          <label htmlFor="site">Site</label>
          <select
            id="site"
            name="site"
            value={siteId}
            onChange={(e) => {
              setSiteId(e.target.value)
              setSure(undefined)
            }}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="date">Date</label>
          <input id="date" name="date" type="date" defaultValue={page.date} required />
        </div>
      </div>
      <div>
        <label htmlFor="address">Address{site && `: ${site.before}`}</label>
        <input
          id="address"
          name="address"
          type="text"
          defaultValue={page.address}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </div>
      <p className="small muted">
        {words.toLocaleString('en-US')} words. To change them, edit the document in Verdandi and
        send it here again. What you’ve filled in here stays.
      </p>

      {problem && <p className="error">{problem}</p>}
      {pending && <p role="status">{doing}</p>}
      {!pending && result.error && (
        <p className="error page-error" role="alert">
          {result.error}
        </p>
      )}
      {!pending && result.ok && (
        <p className="ok" role="status">
          {result.ok}{' '}
          {result.url && (
            <a href={result.url} target="_blank" rel="noreferrer">
              {result.url}
            </a>
          )}
        </p>
      )}

      {sure ? (
        <div className="stack" role="group" aria-label="Are you sure?">
          {sure === 'publish' && (
            <p>Anyone will be able to read this on {site?.name}. Look at the preview first.</p>
          )}
          {sure === 'down' && <p>This takes the page off your site. It stays here.</p>}
          {sure === 'remove' && <p>This removes the draft from Skuldr, but not from Verdandi.</p>}
          {sure !== 'remove' && also.length > 0 && (
            <div>
              <p>
                The whole site goes online, so these other changes in its folder would go too,
                unless the site leaves them out itself:
              </p>
              <ul className="small">
                {also.slice(0, 8).map((file) => (
                  <li key={file}>{file}</li>
                ))}
                {also.length > 8 && <li>and {also.length - 8} more</li>}
              </ul>
            </div>
          )}
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (sure === 'publish')
                  run('Putting it online. This can take a minute…', publishPageAction)
                if (sure === 'down') run('Taking it offline…', takeDownPageAction)
                if (sure === 'remove') run('Removing…', removePageAction)
              }}
            >
              {{ publish: 'Publish', down: 'Take it down', remove: 'Remove it' }[sure]}
            </button>
            <button type="button" onClick={() => setSure(undefined)}>
              Not now
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button type="submit" disabled={pending}>
            Save
          </button>
          <button
            type="button"
            disabled={pending || !site}
            onClick={() => run('Opening the preview…', previewPageAction)}
          >
            Preview
          </button>
          <button
            type="button"
            className="primary"
            disabled={pending || !site}
            onClick={() => setSure('publish')}
          >
            {state === 'draft' ? 'Publish…' : 'Publish changes…'}
          </button>
          {state === 'draft' ? (
            <button type="button" disabled={pending} onClick={() => setSure('remove')}>
              Remove…
            </button>
          ) : (
            <button type="button" disabled={pending} onClick={() => setSure('down')}>
              Take it down…
            </button>
          )}
        </div>
      )}
    </form>
  )
}
