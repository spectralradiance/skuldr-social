import { notFound } from 'next/navigation'
import { desktop } from '../env'
import { previewSite, publishSite, stopPreview } from './commands'
import { isTaken, listSites, orPutBack, place, unplace, urlOf, versionOf, type Site } from './sites'
import { PageError, readPage, writePage, type Page } from './store'

/** Skuldr's own folder. Pages are only for the desktop app. */
export function pagesRoot() {
  if (!desktop) notFound()
  return desktop.folder
}

const g = globalThis as unknown as { skuldrSiteBusy?: boolean }

/** One at a time, as they use the same folders. */
async function alone<T>(work: () => Promise<T>) {
  if (g.skuldrSiteBusy) throw new PageError('It’s still busy with the last thing. Try again soon.')
  g.skuldrSiteBusy = true
  try {
    return await work()
  } finally {
    g.skuldrSiteBusy = false
  }
}

async function both(root: string, id: string, siteId?: string): Promise<[Page, Site]> {
  const page = await readPage(root, id)
  if (!page) throw new PageError('That page isn’t here any more.')
  const site = (await listSites(root)).find((s) => s.id === (siteId ?? page.site))
  if (!site) throw new PageError('Choose a site for it.')
  return [page, site]
}

function check(page: Page, site: Site) {
  if (isTaken(site, page))
    throw new PageError(
      `${site.name} already has something at “${page.address}”. Change the address.`,
    )
}

/** The address of the page as it would be, on this computer. */
export const preview = (root: string, id: string) =>
  alone(async () => {
    const [page, site] = await both(root, id)
    check(page, site)
    const at = await previewSite(site, async (folder) => {
      const was = page.published
      if (was?.site === site.id && was.address !== page.address)
        await unplace({ ...site, folder }, was.address)
      await place(root, page, site, folder)
    })
    return at + site.page.replace('{address}', page.address)
  })

/** Puts the page online, or what has changed in it, and returns its address. */
export const publish = (root: string, id: string) =>
  alone(async () => {
    const [page, site] = await both(root, id)
    if (!page.summary) throw new PageError('Write a line about it first, for the site’s lists.')
    const was = page.published
    if (was && was.site !== site.id)
      throw new PageError('It’s on another site. Take it off there first.')
    check(page, site)
    await stopPreview()
    const version = await versionOf(root, page, site)
    await orPutBack(site, [page.address, ...(was ? [was.address] : [])], async () => {
      if (was && was.address !== page.address) await unplace(site, was.address)
      await place(root, page, site)
      await publishSite(site)
    })
    const at = new Date().toISOString()
    await writePage(root, {
      ...page,
      published: { site: site.id, address: page.address, version, at },
    })
    return urlOf(site, page.address)
  })

/** Takes the page offline. It stays here. */
export const takeDown = (root: string, id: string) =>
  alone(async () => {
    const was = (await readPage(root, id))?.published
    if (!was) return
    const [page, site] = await both(root, id, was.site)
    await orPutBack(site, [was.address], async () => {
      await unplace(site, was.address)
      await publishSite(site)
    })
    await writePage(root, { ...page, published: undefined })
  })

export type PageState = 'draft' | 'published' | 'changed'

export async function stateOf(root: string, page: Page, sites: Site[]): Promise<PageState> {
  if (!page.published) return 'draft'
  const site = sites.find((s) => s.id === page.published?.site)
  return site && (await versionOf(root, page, site)) !== page.published.version
    ? 'changed'
    : 'published'
}
