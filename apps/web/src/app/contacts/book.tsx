'use client'

import { useId, useState, useTransition } from 'react'
import { deleteContactAction, saveContactAction, type ActionState } from '@/app/actions'
import { Avatar } from '@/components/avatar'
import type { Contact } from '@/lib/contacts'

const UNREACHABLE = 'Couldn’t reach Skuldr. Try again in a moment.'

/** A link without the parts that are the same for all of them. */
const shortLink = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

function ContactForm({
  contact,
  onSaved,
  onCancel,
}: {
  contact?: Contact
  onSaved: (message?: string) => void
  onCancel: () => void
}) {
  const id = useId()
  const [error, setError] = useState<string>()
  const [pending, start] = useTransition()

  return (
    <form
      className="contact-form"
      aria-label={contact ? `Edit ${contact.name}` : 'Add a contact'}
      // Not action=, which would clear what was typed when something in it is wrong.
      onSubmit={(e) => {
        e.preventDefault()
        if (pending) return
        const form = new FormData(e.currentTarget)
        setError(undefined)
        start(async () => {
          const result: ActionState = await saveContactAction(contact?.id ?? null, form).catch(
            () => ({ error: UNREACHABLE }),
          )
          if (result.error) setError(result.error)
          else onSaved(result.ok)
        })
      }}
    >
      <div>
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          id={`${id}-name`}
          name="name"
          type="text"
          defaultValue={contact?.name}
          autoComplete="off"
          required
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the form opens when asked for
          autoFocus
        />
      </div>
      <div>
        <label htmlFor={`${id}-tags`}>Tags, with commas between</label>
        <input
          id={`${id}-tags`}
          name="tags"
          type="text"
          defaultValue={contact?.tags.join(', ')}
          placeholder="friend, poetry"
          autoComplete="off"
        />
      </div>
      <div>
        <label htmlFor={`${id}-emails`}>Emails, one per line</label>
        <textarea
          id={`${id}-emails`}
          name="emails"
          rows={3}
          defaultValue={contact?.emails.join('\n')}
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>
      <div>
        <label htmlFor={`${id}-links`}>Links, one per line</label>
        <textarea
          id={`${id}-links`}
          name="links"
          rows={3}
          defaultValue={contact?.links.join('\n')}
          placeholder="instagram.com/name"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>
      {error && (
        <p className="error small wide" role="alert">
          {error}
        </p>
      )}
      <div className="row wide">
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Tags({
  tags,
  current,
  onPick,
}: {
  tags: string[]
  current: string | null
  onPick: (tag: string | null) => void
}) {
  return (
    <div className="contact-tags">
      {tags.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={t === current}
          onClick={() => onPick(t === current ? null : t)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}

export function ContactBook({ contacts }: { contacts: Contact[] }) {
  // Searched here, not by the server, so names never end up in an address or a log.
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const [status, setStatus] = useState<ActionState>({})
  const [deleting, startDelete] = useTransition()

  const tags = [...new Set(contacts.flatMap((c) => c.tags))].toSorted((a, b) => a.localeCompare(b))
  // A tag no one has any more stops applying.
  const tag = picked !== null && tags.includes(picked) ? picked : null
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = contacts.filter((c) => {
    const text = [c.name, ...c.emails, ...c.links, ...c.tags].join('\n').toLowerCase()
    return (tag === null || c.tags.includes(tag)) && words.every((w) => text.includes(w))
  })

  function edit(which: number | 'new' | null) {
    setStatus({})
    setOpen(which)
  }

  function saved(message?: string) {
    setOpen(null)
    setStatus({ ok: message })
  }

  function remove(contact: Contact) {
    if (!confirm(`Delete ${contact.name}? This can’t be undone.`)) return
    setStatus({})
    startDelete(async () => {
      try {
        await deleteContactAction(contact.id)
        setStatus({ ok: `${contact.name} deleted.` })
      } catch {
        setStatus({ error: UNREACHABLE })
      }
    })
  }

  return (
    <section className="card stack">
      {open === 'new' ? (
        <ContactForm onSaved={saved} onCancel={() => edit(null)} />
      ) : (
        <div className="row">
          {contacts.length > 0 && (
            <div className="grow">
              <label htmlFor="contact-search">Search</label>
              <input
                id="contact-search"
                type="search"
                value={search}
                autoComplete="off"
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
          <button className="primary" type="button" onClick={() => edit('new')}>
            Add a contact
          </button>
        </div>
      )}
      <p
        className={`small ${status.error ? 'error' : 'ok'}`}
        role="status"
        // Always there, so a screen reader announces what appears in it.
        style={status.ok || status.error ? undefined : { margin: 0 }}
      >
        {status.error ?? status.ok}
      </p>
      {tags.length > 0 && <Tags tags={tags} current={tag} onPick={setPicked} />}
      {contacts.length === 0 ? (
        <p className="muted">No contacts yet.</p>
      ) : shown.length === 0 ? (
        <p className="muted">No one matches.</p>
      ) : (
        <ul className="contact-list">
          {shown.map((c) => (
            <li key={c.id}>
              {open === c.id ? (
                <ContactForm contact={c} onSaved={saved} onCancel={() => edit(null)} />
              ) : (
                <div className="contact">
                  <Avatar src={null} name={c.name} />
                  <div className="grow">
                    <h3>{c.name}</h3>
                    <div className="contact-details">
                      {c.emails.map((e) => (
                        <a key={e} href={`mailto:${e}`}>
                          {e}
                        </a>
                      ))}
                      {c.links.map((l) => (
                        <a key={l} href={l} target="_blank" rel="noopener noreferrer">
                          {shortLink(l)}
                        </a>
                      ))}
                    </div>
                    {c.tags.length > 0 && <Tags tags={c.tags} current={tag} onPick={setPicked} />}
                  </div>
                  <button
                    type="button"
                    className="link small"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => edit(c.id)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="link small danger"
                    aria-label={`Delete ${c.name}`}
                    disabled={deleting}
                    onClick={() => remove(c)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
