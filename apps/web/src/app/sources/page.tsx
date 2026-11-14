import { listSubscriptions } from '@/lib/feeds/service'
import { requireUser } from '@/lib/session'
import { removeSourceAction, setTagsAction } from '../actions'
import { AddSourceForm, ImportOpmlForm } from './forms'

const KIND_LABEL = { rss: 'RSS', bsky_author: 'Bluesky' } as const

export default async function SourcesPage() {
  const user = await requireUser()
  const subs = await listSubscriptions(user.did)

  return (
    <div className="stack">
      <h1>Sources</h1>
      <div className="card">
        <AddSourceForm />
      </div>
      <div className="card stack">
        <ImportOpmlForm />
        <p className="small muted">
          <a href="/opml">Export your subscriptions as OPML</a> — works with any feed reader.
        </p>
      </div>

      {subs.length > 0 && (
        <table className="sources">
          <tbody>
            {subs.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="title">{s.customTitle ?? s.title ?? s.url}</div>
                  <div className="small muted">
                    {KIND_LABEL[s.kind]} ·{' '}
                    {s.lastError ? (
                      <span className="error">Error: {s.lastError}</span>
                    ) : s.lastFetchedAt ? (
                      `updated ${s.lastFetchedAt.toLocaleString()}`
                    ) : (
                      'not fetched yet'
                    )}
                  </div>
                </td>
                <td>
                  <form action={setTagsAction} className="inline-form">
                    <input type="hidden" name="subscriptionId" value={s.id} />
                    <input
                      type="text"
                      name="tags"
                      defaultValue={s.tags.join(', ')}
                      placeholder="Add tags"
                      aria-label={`Tags for ${s.title ?? s.url}`}
                    />
                    <button type="submit">Save</button>
                  </form>
                </td>
                {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- labelled by the Remove button, deeper than the rule looks */}
                <td className="actions">
                  <form action={removeSourceAction}>
                    <input type="hidden" name="subscriptionId" value={s.id} />
                    <button type="submit" className="link danger">
                      Remove
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
