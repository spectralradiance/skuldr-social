'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { Suggestion } from '@/lib/directory'

const SOURCE_LABEL: Record<Suggestion['source'], string> = {
  directory: 'Directory',
  instance: 'Followed here',
  bluesky: 'Bluesky',
}

/**
 * Text input with live suggestions from the feed directory, feeds others on
 * this instance follow, and Bluesky accounts. Picking one fills in its feed
 * URL or handle; anything typed by hand still works as before.
 */
export function SourceSearch({ onPicked }: { onPicked?: () => void }) {
  const [value, setValue] = useState('')
  const [picked, setPicked] = useState<Suggestion | null>(null)
  const [results, setResults] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const latest = useRef(0)

  // Too short, a URL, or already picked: nothing to suggest. Hidden while rendering
  // rather than cleared in the effect, which would render twice.
  const query = value.trim()
  const searchable = !picked && query.length >= 2 && !/^https?:\/\//i.test(query)
  const shown = searchable ? results : []

  useEffect(() => {
    if (!searchable) return
    const id = ++latest.current
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/sources/suggest?q=${encodeURIComponent(query)}`)
        const data = (await res.json()) as { suggestions?: Suggestion[] }
        if (id === latest.current) {
          setResults(data.suggestions ?? [])
          setActive(-1)
          setOpen(true)
        }
      } catch {
        // suggestions are best-effort
      }
    }, 180)
    return () => clearTimeout(timer)
  }, [query, searchable])

  function pick(s: Suggestion) {
    setPicked(s)
    setValue(s.value)
    setOpen(false)
    onPicked?.()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || shown.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % shown.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a <= 0 ? shown.length - 1 : a - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      pick(shown[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = open && shown.length > 0
  return (
    <div className="combobox">
      <input
        id="source"
        name="source"
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search: abc news, xkcd… or paste a URL / @handle"
        required
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setPicked(null)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => shown.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {picked && (
        <p className="small muted picked">
          Adding <strong>{picked.title}</strong>
        </p>
      )}
      {showList && (
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- the ARIA combobox pattern: a listbox of options driven by the input
        <ul className="suggestions" role="listbox" id={listId}>
          {shown.map((s, i) => (
            <li
              key={`${s.source}:${s.value}`}
              id={`${listId}-${i}`}
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- see the listbox above
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(s)
              }}
              onMouseEnter={() => setActive(i)}
            >
              {s.avatar ? (
                <img src={s.avatar} alt="" className="sugg-avatar" />
              ) : (
                <span className="sugg-avatar" />
              )}
              <span className="grow">
                <span className="sugg-title">{s.title}</span>
                {s.detail && <span className="small muted"> {s.detail}</span>}
              </span>
              <span className="pill small-pill">{SOURCE_LABEL[s.source]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
