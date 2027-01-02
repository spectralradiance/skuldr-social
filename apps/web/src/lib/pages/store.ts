import { randomUUID } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'

/**
 * Pages to publish, each a folder of ordinary files in Skuldr's own folder: page.json, text.md and
 * pictures. Private until they're published. Everything here takes `root`, which is that folder.
 */

/** Something to tell the person. */
export class PageError extends Error {}

const ADDRESS = /^[a-z\d]+(?:-[a-z\d]+)*$/
const isDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s))

const pageSchema = z.object({
  title: z.string(),
  /** The last part of its web address, and the name of its file on the site. */
  address: z.string(),
  summary: z.string(),
  date: z.string(),
  /** The site's id in sites.json. */
  site: z.string().optional(),
  /** The document in Verdandi. */
  source: z.string().optional(),
  arrivedAt: z.string(),
  /** What's online now. */
  published: z
    .object({ site: z.string(), address: z.string(), version: z.string(), at: z.string() })
    .optional(),
})
type Stored = z.infer<typeof pageSchema>
export type Page = Stored & { id: string }

const draftSchema = z.object({
  format: z.literal('norn-draft/1'),
  title: z.string(),
  source: z.string().optional(),
  sentAt: z.string(),
})

const pagesIn = (root: string) => path.join(root, 'Pages')

export function folderOf(root: string, id: string) {
  if (!ADDRESS.test(id)) throw new PageError('That page isn’t here.')
  return path.join(pagesIn(root), id)
}

const foldersIn = async (folder: string) =>
  (await readdir(folder, { withFileTypes: true }).catch(() => []))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)

/** Written whole or not at all. */
async function write(file: string, text: string) {
  const making = `${file}.${randomUUID()}`
  await writeFile(making, text, 'utf8')
  await rename(making, file)
}

export async function readPage(root: string, id: string): Promise<Page | null> {
  const text = await readFile(path.join(folderOf(root, id), 'page.json'), 'utf8').catch(() => null)
  return text === null ? null : { ...pageSchema.parse(JSON.parse(text)), id }
}

export const readText = (root: string, id: string) =>
  readFile(path.join(folderOf(root, id), 'text.md'), 'utf8')

export async function writePage(root: string, { id, ...page }: Page) {
  await write(path.join(folderOf(root, id), 'page.json'), JSON.stringify(page, null, 2))
}

/** Newest first. One that can't be read is left out, and left alone. */
export async function listPages(root: string): Promise<Page[]> {
  const ids = (await foldersIn(pagesIn(root))).filter((id) => ADDRESS.test(id))
  const pages = await Promise.all(
    ids.map((id) =>
      readPage(root, id).catch((err: unknown) => {
        console.error(`could not read the page ${id}`, err)
        return null
      }),
    ),
  )
  return pages
    .filter((page) => page !== null)
    .toSorted((a, b) => b.arrivedAt.localeCompare(a.arrivedAt))
}

export function toAddress(title: string) {
  const words = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '')
    .replace(/[^a-z\d]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '')
  return words || 'page'
}

/** Checks what was typed in the form. */
export function parsePage(form: {
  title: string
  address: string
  summary: string
  date: string
  site: string
}) {
  const fields = {
    title: form.title.trim(),
    address: form.address.trim(),
    summary: form.summary.trim().replace(/\s+/g, ' '),
    date: form.date.trim(),
    site: form.site,
  }
  if (!fields.title) throw new PageError('Give it a title.')
  if (!ADDRESS.test(fields.address) || fields.address.length > 80)
    throw new PageError('The address can have small letters, numbers and single hyphens.')
  if (!isDate(fields.date)) throw new PageError('Choose a date.')
  return fields
}

let taking: Promise<void> = Promise.resolve()

/** Makes pages of the drafts that Verdandi has sent, or brings up to date those it sent before. */
export function takeDrafts(root: string): Promise<void> {
  taking = taking.then(async () => {
    const drafts = path.join(root, 'Drafts')
    const waiting = []
    for (const name of await foldersIn(drafts)) {
      const folder = path.join(drafts, name)
      try {
        const about = draftSchema.parse(
          JSON.parse(await readFile(path.join(folder, 'draft.json'), 'utf8')),
        )
        waiting.push({ folder, about })
      } catch (err) {
        // It stays, for a version of Skuldr that knows what it is.
        console.error(`could not read the draft ${name}`, err)
      }
    }
    waiting.sort((a, b) => a.about.sentAt.localeCompare(b.about.sentAt))
    for (const { folder, about } of waiting) {
      try {
        await take(root, folder, about)
      } catch (err) {
        console.error('could not take in a draft', err)
      }
    }
  })
  return taking
}

async function take(root: string, draft: string, about: z.infer<typeof draftSchema>) {
  const pages = await listPages(root)
  const known = about.source ? pages.find((page) => page.source === about.source) : undefined
  const address = toAddress(about.title)
  let id = known?.id ?? address
  if (!known) {
    const used = new Set(await foldersIn(pagesIn(root)))
    for (let n = 2; used.has(id); n++) id = `${address}-${n}`
  }
  const folder = folderOf(root, id)
  await mkdir(folder, { recursive: true })
  await rm(path.join(folder, 'pictures'), { recursive: true, force: true })
  await cp(path.join(draft, 'pictures'), path.join(folder, 'pictures'), {
    recursive: true,
  }).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'ENOENT') throw err
  })
  await write(path.join(folder, 'text.md'), await readFile(path.join(draft, 'text.md'), 'utf8'))
  // What was filled in here is kept.
  await writePage(root, {
    title: about.title,
    address,
    summary: '',
    // Today, where this computer is.
    date: new Date().toLocaleDateString('sv-SE'),
    ...known,
    id,
    source: about.source,
    arrivedAt: about.sentAt,
  })
  await rm(draft, { recursive: true, force: true })
}

/** Puts a page that isn't online out of the way, where it can still be found. */
export async function removePage(root: string, id: string) {
  const page = await readPage(root, id)
  if (!page) return
  if (page.published) throw new PageError('Take it off your site first.')
  const removed = path.join(pagesIn(root), '.removed')
  await mkdir(removed, { recursive: true })
  await rename(folderOf(root, id), path.join(removed, `${id}-${Date.now()}`))
}
