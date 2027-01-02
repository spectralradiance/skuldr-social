import type { Metadata } from 'next'
import Link from 'next/link'
import { pagesRoot, stateOf } from '@/lib/pages'
import { listSites, type Site } from '@/lib/pages/sites'
import { listPages, takeDrafts } from '@/lib/pages/store'
import { requireUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Pages · Skuldr' }

const STATES = {
  draft: 'Draft',
  published: 'Online',
  changed: 'Online, with changes that aren’t',
}

export default async function PagesPage() {
  await requireUser()
  const root = pagesRoot()
  await takeDrafts(root)
  const sites: Site[] = await listSites(root).catch(() => [])
  const pages = await Promise.all(
    (await listPages(root)).map(async (page) => ({
      ...page,
      state: await stateOf(root, page, sites),
    })),
  )

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Pages</h1>
      <p className="muted">
        For your own sites. They’re kept on this computer, and nobody sees them until you publish.
      </p>
      {pages.length === 0 ? (
        <p className="card">
          Nothing here yet. In Verdandi, open a document, choose Export, and then Send to Skuldr.
        </p>
      ) : (
        <ul className="page-list">
          {pages.map((page) => (
            <li key={page.id} className="card">
              <Link href={`/pages/${page.id}`}>{page.title}</Link>
              <span className="small muted">
                {STATES[page.state]}
                {page.published &&
                  ` · ${sites.find((s) => s.id === page.published?.site)?.name ?? page.published.site}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
