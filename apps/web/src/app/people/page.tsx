import { Avatar } from '@/components/avatar'
import type { Person } from '@/lib/feeds/bsky'
import { listSubscriptions } from '@/lib/feeds/service'
import { findPeople } from '@/lib/people'
import { requireUser } from '@/lib/session'
import { addAllFollowsAction, addPersonAction, removePersonAction, setTagsAction } from '../actions'

/** How many of your Bluesky follows to list; the button adds them all. */
const LISTED = 30

function People({ people, inFeed }: { people: Person[]; inFeed: Set<string> }) {
  return (
    <ul className="people">
      {people.map((p) => (
        <li key={p.did}>
          <Avatar src={p.avatar} name={p.name} />
          <div className="grow">
            <a
              className="sugg-title"
              href={`https://bsky.app/profile/${p.did}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {p.name}
            </a>{' '}
            <span className="small muted">@{p.handle}</span>
            {p.bio && <p className="small muted bio">{p.bio}</p>}
          </div>
          {inFeed.has(p.did) ? (
            <span className="small muted">In your feed</span>
          ) : (
            <form action={addPersonAction}>
              <input type="hidden" name="did" value={p.did} />
              <button type="submit" aria-label={`Add ${p.name} to your feed`}>
                Add
              </button>
            </form>
          )}
        </li>
      ))}
    </ul>
  )
}

type Added = Awaited<ReturnType<typeof listSubscriptions>>[number]

/** The people in the feed, to tag or remove. */
function InFeed({ people }: { people: Added[] }) {
  return (
    <table className="in-feed">
      <tbody>
        {people.map((p) => {
          const name = p.customTitle ?? p.title ?? p.url
          return (
            <tr key={p.id}>
              <td className="photo">
                <Avatar src={p.avatar} name={name} size={36} />
              </td>
              <td>
                <a
                  className="title"
                  href={p.siteUrl ?? `https://bsky.app/profile/${p.url}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {name}
                </a>
                <div className="small muted">
                  {p.lastError ? (
                    <span className="error">Error: {p.lastError}</span>
                  ) : p.lastFetchedAt ? (
                    `updated ${p.lastFetchedAt.toLocaleString()}`
                  ) : (
                    'not fetched yet'
                  )}
                </div>
              </td>
              <td>
                <form action={setTagsAction} className="inline-form">
                  <input type="hidden" name="subscriptionId" value={p.id} />
                  <input
                    type="text"
                    name="tags"
                    defaultValue={p.tags.join(', ')}
                    placeholder="Add tags"
                    aria-label={`Tags for ${name}`}
                  />
                  <button type="submit">Save</button>
                </form>
              </td>
              {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- labelled by the Remove button, deeper than the rule looks */}
              <td className="actions">
                <form action={removePersonAction}>
                  <input type="hidden" name="subscriptionId" value={p.id} />
                  <button type="submit" className="link danger" aria-label={`Remove ${name}`}>
                    Remove
                  </button>
                </form>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const user = await requireUser()
  const q = ((await searchParams).q ?? '').trim().slice(0, 100)
  const [{ inFeed, results, similar, follows }, added] = await Promise.all([
    findPeople(user.did, q),
    listSubscriptions(user.did),
  ])

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>People</h1>
      <p className="muted">
        Adding someone puts their posts in your feed here. It doesn’t follow them on Bluesky, and
        they aren’t told.
      </p>

      <section className="card stack">
        <form className="row">
          <div className="grow">
            <label htmlFor="q">Search Bluesky by name, handle or topic</label>
            <input id="q" name="q" type="text" defaultValue={q} placeholder="poetry, astronomy…" />
          </div>
          <button className="primary" type="submit">
            Search
          </button>
        </form>
        {q &&
          (results === null ? (
            <p className="error">Couldn’t reach Bluesky. Try again in a moment.</p>
          ) : results.length ? (
            <People people={results} inFeed={inFeed} />
          ) : (
            <p className="muted">No one found for “{q}”.</p>
          ))}
      </section>

      {!q && (
        <>
          {added.length > 0 && (
            <section className="card stack">
              <h2 style={{ margin: 0, fontSize: 18 }}>In your feed</h2>
              <InFeed people={added} />
            </section>
          )}

          <section className="card stack">
            <h2 style={{ margin: 0, fontSize: 18 }}>You might like</h2>
            {similar?.length ? (
              <People people={similar} inFeed={inFeed} />
            ) : (
              <p className="muted">
                {similar
                  ? 'Add a few people and suggestions like them show here.'
                  : 'Couldn’t load suggestions.'}
              </p>
            )}
          </section>

          <section className="card stack">
            <h2 style={{ margin: 0, fontSize: 18 }}>People you follow on Bluesky</h2>
            {follows === null ? (
              <p className="muted">Couldn’t load who you follow on Bluesky.</p>
            ) : follows.length === 0 ? (
              <p className="muted">Everyone you follow there is in your feed already.</p>
            ) : (
              <>
                <form action={addAllFollowsAction} className="row">
                  <button className="primary" type="submit">
                    Add all {follows.length}
                  </button>
                  <span className="small muted">You can remove anyone above.</span>
                </form>
                <People people={follows.slice(0, LISTED)} inFeed={inFeed} />
                {follows.length > LISTED && (
                  <p className="small muted">and {follows.length - LISTED} more</p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
