import type { Person } from '@/lib/feeds/bsky'
import { findPeople } from '@/lib/people'
import { requireUser } from '@/lib/session'
import { addAllFollowsAction, addPersonAction } from '../actions'

/** How many of your Bluesky follows to list; the button adds them all. */
const LISTED = 30

function People({ people, inFeed }: { people: Person[]; inFeed: Set<string> }) {
  return (
    <ul className="people">
      {people.map((p) => (
        <li key={p.did}>
          {p.avatar ? (
            <img src={p.avatar} alt="" className="sugg-avatar" loading="lazy" />
          ) : (
            <span className="sugg-avatar" />
          )}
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

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const user = await requireUser()
  const q = ((await searchParams).q ?? '').trim().slice(0, 100)
  const { inFeed, results, similar, follows } = await findPeople(user.did, q)

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Find people</h1>
      <p className="muted">
        Adding someone puts their posts in your feed here. It doesn’t follow them on Bluesky, and
        they aren’t told.
      </p>

      <section className="card stack">
        <form className="row">
          <div className="grow">
            <label htmlFor="q">Search Bluesky by name or topic</label>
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
                  <span className="small muted">You can remove anyone in Sources.</span>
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
