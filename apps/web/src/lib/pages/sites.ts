import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { z } from 'zod'
import { folderOf, PageError, readText, type Page } from './store'

/**
 * The websites pages are published to: folders on this computer, each with a place for Markdown
 * files and one for pictures, and commands of its own for trying it and putting it online. So it
 * works with any site that's made of files, wherever it's hosted. They're in sites.json, in
 * Skuldr's folder, which only the person edits: nothing a page sends can change a command.
 */
const inside = z
  .string()
  .refine((p) => !path.isAbsolute(p) && !p.split(/[\\/]/).includes('..'), 'must be inside the site')

const siteSchema = z.object({
  id: z.string().regex(/^[a-z\d-]+$/),
  name: z.string(),
  url: z.url().transform((url) => url.replace(/\/$/, '')),
  folder: z.string().refine((p) => path.isAbsolute(p), 'must be a whole path'),
  /** Where its Markdown files go. */
  text: inside,
  /** Where pictures go, in a folder for each page, and how the site's addresses for them begin. */
  pictures: inside,
  picturesUrl: z.string().startsWith('/'),
  /** A page's address on the site, with {address} in it. */
  page: z.string().startsWith('/').includes('{address}'),
  preview: z.string().min(1),
  publish: z.string().min(1),
})
export type Site = z.infer<typeof siteSchema>

export async function listSites(root: string): Promise<Site[]> {
  const text = await readFile(path.join(root, 'sites.json'), 'utf8').catch(() => null)
  if (text === null) return []
  try {
    return z.array(siteSchema).parse(JSON.parse(text))
  } catch (err) {
    console.error('sites.json', err)
    throw new PageError('There’s a mistake in sites.json, in the Skuldr folder in Documents.')
  }
}

export const urlOf = (site: Site, address: string) =>
  site.url + site.page.replace('{address}', address)

const placesOf = (site: Site, address: string, folder = site.folder) => ({
  text: path.join(folder, site.text, `${address}.md`),
  pictures: path.join(folder, site.pictures, address),
})

/** The page as the site's Markdown file. JSON's strings are YAML's too. */
export function render(page: Page, text: string, site: Site) {
  const pictures = `${site.picturesUrl.replace(/\/$/, '')}/${page.address}/`
  const body = text.replace(/(!\[[^\]]*\]\()pictures\//g, (_, before: string) => before + pictures)
  return [
    '---',
    '# Published from Skuldr, which writes over what’s changed here.',
    `title: ${JSON.stringify(page.title)}`,
    `summary: ${JSON.stringify(page.summary)}`,
    `date: ${page.date}`,
    '---',
    '',
    body,
  ].join('\n')
}

const picturesOf = async (root: string, page: Page) => {
  const folder = path.join(folderOf(root, page.id), 'pictures')
  const names = await readdir(folder).catch(() => [])
  return names.toSorted().map((name) => ({ name, file: path.join(folder, name) }))
}

/** Changes with anything that shows on the site. */
export async function versionOf(root: string, page: Page, site: Site) {
  const hash = createHash('sha256').update(render(page, await readText(root, page.id), site))
  for (const { name, file } of await picturesOf(root, page))
    hash.update(`\0${name}\0`).update(await readFile(file))
  return hash.digest('hex')
}

const LONGEST = 2000

/** Puts the page in the site's folder, or in a copy of it. */
export async function place(root: string, page: Page, site: Site, folder = site.folder) {
  const to = placesOf(site, page.address, folder)
  await rm(to.pictures, { recursive: true, force: true })
  const pictures = await picturesOf(root, page)
  if (pictures.length > 0) await mkdir(to.pictures, { recursive: true })
  for (const { name, file } of pictures) {
    const target = path.join(to.pictures, name)
    if (/\.(?:jpe?g|png|webp|avif)$/i.test(name)) {
      // Made anew, so what a camera adds, such as where it was taken, stays behind.
      await sharp(file)
        .rotate()
        .resize({ width: LONGEST, height: LONGEST, fit: 'inside', withoutEnlargement: true })
        .toFile(target)
    } else await cp(file, target)
  }
  await mkdir(path.dirname(to.text), { recursive: true })
  await writeFile(to.text, render(page, await readText(root, page.id), site), 'utf8')
}

/**
 * Runs `work` on the site's folder and, if it fails, puts back what was at these addresses, so that
 * the next time the site goes online for another reason, nothing unfinished goes with it.
 */
export async function orPutBack<T>(site: Site, addresses: string[], work: () => Promise<T>) {
  const kept = await mkdtemp(path.join(tmpdir(), 'skuldr-kept-'))
  const all = [...new Set(addresses)].flatMap((address) =>
    Object.entries(placesOf(site, address)).map(([kind, at]) => ({
      at,
      copy: path.join(kept, `${kind}-${address}`),
    })),
  )
  try {
    for (const { at, copy } of all) if (existsSync(at)) await cp(at, copy, { recursive: true })
    try {
      return await work()
    } catch (err) {
      for (const { at, copy } of all) {
        await rm(at, { recursive: true, force: true })
        if (existsSync(copy)) await cp(copy, at, { recursive: true })
      }
      throw err
    }
  } finally {
    await rm(kept, { recursive: true, force: true })
  }
}

export async function unplace(site: Site, address: string) {
  for (const at of Object.values(placesOf(site, address)))
    await rm(at, { recursive: true, force: true })
}

/** Whether something that Skuldr didn't put there has this address. */
export function isTaken(site: Site, page: Page) {
  const ours = page.published?.site === site.id && page.published.address === page.address
  return !ours && Object.values(placesOf(site, page.address)).some((at) => existsSync(at))
}

const slashes = (p: string) => p.replaceAll('\\', '/').replace(/\/$/, '')

/**
 * What else has changed in the site's folder since its last commit. Publishing puts the whole site
 * online, so these would go too.
 */
export async function otherChanges(site: Site, ours: string[]): Promise<string[]> {
  const status = await promisify(execFile)(
    'git',
    ['-c', 'core.quotePath=false', 'status', '--porcelain', '-uall', '--no-renames', '--', '.'],
    { cwd: site.folder, windowsHide: true },
  ).catch(() => null)
  if (!status) return []
  const mine = ours.flatMap((address) => [
    `${slashes(site.text)}/${address}.md`,
    `${slashes(site.pictures)}/${address}/`,
  ])
  return status.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^"|"$/g, ''))
    .filter((file) => !mine.some((m) => file === m || (m.endsWith('/') && file.startsWith(m))))
}
