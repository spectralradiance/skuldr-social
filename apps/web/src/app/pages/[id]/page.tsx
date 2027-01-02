import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Icon } from '@/components/icons'
import { pagesRoot, stateOf } from '@/lib/pages'
import { listSites, otherChanges, urlOf, type Site } from '@/lib/pages/sites'
import { listPages, PageError, readText, takeDrafts } from '@/lib/pages/store'
import { requireUser } from '@/lib/session'
import { PageEditor } from './editor'

export const metadata: Metadata = { title: 'Page · Skuldr' }

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const root = pagesRoot()
  const { id } = await params
  await takeDrafts(root)
  const pages = await listPages(root)
  const page = pages.find((p) => p.id === id)
  if (!page) notFound()

  let sites: Site[] = []
  let problem: string | undefined
  try {
    sites = await listSites(root)
    if (sites.length === 0) problem = 'No site is set up yet, so this can’t be published.'
  } catch (err) {
    if (!(err instanceof PageError)) throw err
    problem = err.message
  }
  const others = await Promise.all(
    sites.map(async (site) => {
      const ours = pages.flatMap((p) =>
        p.published?.site === site.id ? [p.published.address] : [],
      )
      return [site.id, await otherChanges(site, ours)] as const
    }),
  )
  const live = sites.find((s) => s.id === page.published?.site)
  const words = (await readText(root, id)).split(/\s+/).filter(Boolean).length

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <Link href="/pages" className="back">
        <Icon name="back" /> Pages
      </Link>
      <h1>{page.title}</h1>
      <PageEditor
        // What comes in from Verdandi, and what's saved, shows at once.
        key={page.arrivedAt}
        page={page}
        words={words}
        state={await stateOf(root, page, sites)}
        liveUrl={live && page.published ? urlOf(live, page.published.address) : undefined}
        sites={sites.map(({ id: siteId, name, url, page: path }) => ({
          id: siteId,
          name,
          before: url + path.slice(0, path.indexOf('{address}')),
        }))}
        others={Object.fromEntries(others)}
        problem={problem}
      />
    </div>
  )
}
