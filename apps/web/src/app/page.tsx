import Link from 'next/link'
import { after } from 'next/server'
import type { Layout } from '@/db/schema'
import { listFilters } from '@/lib/feeds/filters'
import { getTimeline, listTags, refreshStaleFeeds, type TimelineItem } from '@/lib/feeds/service'
import { requireUser } from '@/lib/session'
import { refreshAction } from './actions'

const LAYOUTS: Layout[] = ['timeline', 'grid', 'magazine']

type Search = { tag?: string; layout?: string; before?: string }

function timeAgo(d: Date) {
  const s = (Date.now() - d.getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function href(base: Search, patch: Partial<Search>) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) params.set(k, v)
  const qs = params.toString()
  return qs ? `/?${qs}` : '/'
}

function Item({ item, showImage }: { item: TimelineItem; showImage: boolean }) {
  const heading = item.title ?? (item.kind === 'post' ? null : item.url)
  return (
    <article className="item">
      {showImage && item.imageUrl && (
        <img
          className="thumb"
          src={item.imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      )}
      <div className="body">
        <div className="meta">
          <span>{item.sourceTitle}</span>
          {item.author && item.author !== item.sourceTitle && <span>· {item.author}</span>}
          <span>· {timeAgo(item.publishedAt)}</span>
          {item.kind === 'video' && <span>· video</span>}
        </div>
        {heading && (
          <h3>
            {item.url ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                {heading}
              </a>
            ) : (
              heading
            )}
          </h3>
        )}
        {item.summary && <p>{item.summary}</p>}
        {item.categories.length > 0 && (
          <div className="cats">
            {item.categories.slice(0, 4).map((c) => (
              <span key={c}>{c}</span>
            ))}
          </div>
        )}
        {!heading && item.url && (
          <a className="small" href={item.url} target="_blank" rel="noopener noreferrer">
            View on Bluesky
          </a>
        )}
      </div>
    </article>
  )
}

export default async function FeedPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser()
  const search = await searchParams
  const layout: Layout = LAYOUTS.includes(search.layout as Layout)
    ? (search.layout as Layout)
    : (user.settings.layout ?? 'timeline')
  const before = search.before ? new Date(search.before) : undefined

  const [tags, filters] = await Promise.all([
    listTags(user.did),
    listFilters(user.did, { enabledOnly: true }),
  ])
  const items = await getTimeline(user.did, {
    tag: search.tag,
    before: before && !Number.isNaN(before.getTime()) ? before : undefined,
    filters,
  })

  // Without a separate worker (embedded dev database), refresh after responding.
  if (!process.env.DATABASE_URL) after(() => refreshStaleFeeds({ userDid: user.did }))

  const last = items.at(-1)
  return (
    <>
      <div className="toolbar">
        <Link
          className={`pill ${!search.tag ? 'active' : ''}`}
          href={href(search, { tag: undefined, before: undefined })}
        >
          All
        </Link>
        {tags.map((t) => (
          <Link
            key={t.name}
            className={`pill ${search.tag === t.name ? 'active' : ''}`}
            href={href(search, { tag: t.name, before: undefined })}
          >
            {t.name}
          </Link>
        ))}
        <span className="spacer" />
        {filters.length > 0 && (
          <Link className="small muted" href="/filters">
            {filters.length} {filters.length === 1 ? 'filter' : 'filters'} on
          </Link>
        )}
        <div className="segmented" aria-label="Layout">
          {LAYOUTS.map((l) => (
            <Link
              key={l}
              className={l === layout ? 'active' : ''}
              href={href(search, { layout: l })}
            >
              {l}
            </Link>
          ))}
        </div>
        <form action={refreshAction}>
          <button type="submit">Refresh</button>
        </form>
      </div>

      {items.length === 0 ? (
        <div className="empty card">
          <p>{search.tag || before ? 'Nothing here yet.' : 'Your feed is empty.'}</p>
          <Link className="button primary" href="/sources">
            Add sources
          </Link>
        </div>
      ) : (
        <div className={`layout-${layout}`}>
          {items.map((item) => (
            <Item
              key={item.id}
              item={item}
              showImage={layout !== 'timeline' || item.kind !== 'post'}
            />
          ))}
        </div>
      )}

      {last && items.length >= 60 && (
        <p style={{ marginTop: 24 }}>
          <Link className="button" href={href(search, { before: last.publishedAt.toISOString() })}>
            Older
          </Link>
        </p>
      )}
    </>
  )
}
