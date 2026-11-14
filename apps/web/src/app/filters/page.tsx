import type { FilterField, FilterOp } from '@/db/schema'
import { FILTER_FIELDS, FILTER_OPS, listFilters } from '@/lib/feeds/filters'
import { listSubscriptions, listTags } from '@/lib/feeds/service'
import { requireUser } from '@/lib/session'
import { deleteFilterAction, toggleFilterAction } from '../actions'
import { AddFilterForm } from './form'

const toOptions = <K extends string>(m: Record<K, string>) =>
  (Object.entries(m) as [K, string][]).map(([value, label]) => ({ value, label }))

export default async function FiltersPage() {
  const user = await requireUser()
  const [filters, tags, subs] = await Promise.all([
    listFilters(user.did),
    listTags(user.did),
    listSubscriptions(user.did),
  ])
  const sourceName = new Map(subs.map((s) => [s.id, s.customTitle ?? s.title ?? s.url]))

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div>
        <h1 style={{ marginBottom: 4 }}>Filters</h1>
        <p className="muted" style={{ margin: 0 }}>
          Every item must pass every filter that applies to it. Use <em>does not contain</em> to
          hide things, and <em>contains</em> to keep only matching items from a source or tag.{' '}
          <em>Category</em> matches the topics a feed attaches to each item (RSS categories, Bluesky
          hashtags).
        </p>
      </div>

      <div className="card">
        <AddFilterForm
          fields={toOptions(FILTER_FIELDS)}
          ops={toOptions(FILTER_OPS)}
          scopes={[
            { label: 'Tag', options: tags.map((t) => ({ value: `tag:${t.name}`, label: t.name })) },
            {
              label: 'Source',
              options: subs.map((s) => ({ value: `source:${s.id}`, label: sourceName.get(s.id)! })),
            },
          ]}
        />
      </div>

      {filters.length === 0 ? (
        <p className="muted">No filters yet.</p>
      ) : (
        <ul className="filter-list">
          {filters.map((f) => (
            <li key={f.id} className={f.enabled ? '' : 'disabled'}>
              <span className="grow">
                <strong>{FILTER_FIELDS[f.field as FilterField]}</strong>{' '}
                {FILTER_OPS[f.op as FilterOp]} <code>{f.value}</code>
                {f.caseSensitive && <span className="pill small-pill">match case</span>}
                <span className="muted small">
                  {' '}
                  ·{' '}
                  {f.scopeSubscriptionId != null
                    ? `only ${sourceName.get(f.scopeSubscriptionId) ?? 'one source'}`
                    : f.scopeTag != null
                      ? `only sources tagged ${f.scopeTag}`
                      : 'all sources'}
                </span>
              </span>
              <form action={toggleFilterAction}>
                <input type="hidden" name="id" value={f.id} />
                <input type="hidden" name="enabled" value={String(!f.enabled)} />
                <button type="submit">{f.enabled ? 'Pause' : 'Resume'}</button>
              </form>
              <form action={deleteFilterAction}>
                <input type="hidden" name="id" value={f.id} />
                <button type="submit" className="link danger">
                  Delete
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
