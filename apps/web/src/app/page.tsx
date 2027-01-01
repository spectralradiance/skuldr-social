import Link from 'next/link'
import { after } from 'next/server'
import { Icon } from '@/components/icons'
import { Post, type LiveStates } from '@/components/post'
import type { Layout } from '@/db/schema'
import { getUserAgent } from '@/lib/agent'
import { publicAgent } from '@/lib/feeds/bsky'
import { listFilters } from '@/lib/feeds/filters'
import { getLiveStates } from '@/lib/feeds/posts'
import { getTimeline, listTags, refreshStaleFeeds } from '@/lib/feeds/service'
import { requireUser } from '@/lib/session'
import { refreshAction } from './actions'

const LAYOUTS: Layout[] = ['timeline', 'grid', 'magazine']

type Search = { tag?: string; layout?: string; before?: string }

function href(base: Search, patch: Partial<Search>) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) params.set(k, v)
  const qs = params.toString()
  return qs ? `/?${qs}` : '/'
}

async function loadLive(userDid: string, uris: string[]): Promise<LiveStates> {
  try {
    return await getLiveStates((await getUserAgent(userDid)) ?? publicAgent, uris)
  } catch {
    return new Map() // The feed still reads without its counts.
  }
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
  // Not awaited: posts show at once, and their likes and replies follow.
  const live = loadLive(
    user.did,
    items.map((i) => i.uri),
  )

  // Without a separate worker (embedded dev database), refresh after responding.
  if (!process.env.DATABASE_URL) after(() => refreshStaleFeeds({ userDid: user.did }))

  const last = items.at(-1)
  return (
    <div className={`feed feed-${layout}`}>
      <div className="feed-bar">
        <nav className="tabs" aria-label="Tags">
          <Link
            aria-current={search.tag ? undefined : 'page'}
            href={href(search, { tag: undefined, before: undefined })}
          >
            Everyone
          </Link>
          {tags.map((t) => (
            <Link
              key={t.name}
              aria-current={search.tag === t.name ? 'page' : undefined}
              href={href(search, { tag: t.name, before: undefined })}
            >
              {t.name}
            </Link>
          ))}
        </nav>
        <div className="feed-tools">
          {filters.length > 0 && (
            <Link className="small muted filters-on" href="/filters">
              {filters.length} {filters.length === 1 ? 'filter' : 'filters'} on
            </Link>
          )}
          <div className="segmented" role="group" aria-label="Layout">
            {LAYOUTS.map((l) => (
              <Link
                key={l}
                aria-current={l === layout ? 'true' : undefined}
                aria-label={`${l} layout`}
                title={l}
                href={href(search, { layout: l })}
              >
                <Icon name={l} size={18} />
              </Link>
            ))}
          </div>
          <form action={refreshAction}>
            <button type="submit" className="icon-button" aria-label="Refresh" title="Refresh">
              <Icon name="refresh" size={18} />
            </button>
          </form>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty card">
          <p>{search.tag || before ? 'Nothing here yet.' : 'Your feed is empty.'}</p>
          <Link className="button primary" href="/people">
            Find people
          </Link>
        </div>
      ) : (
        <div className="posts">
          {items.map((item) => (
            <Post key={item.id} post={item} live={live} />
          ))}
        </div>
      )}

      {last && items.length >= 60 && (
        <p className="older">
          <Link className="button" href={href(search, { before: last.publishedAt.toISOString() })}>
            Older posts
          </Link>
        </p>
      )}
    </div>
  )
}
