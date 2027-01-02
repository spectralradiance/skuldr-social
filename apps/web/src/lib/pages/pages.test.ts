import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { preview, publish, stateOf, takeDown } from '.'
import { stopPreview } from './commands'
import { listSites, otherChanges } from './sites'
import {
  listPages,
  parsePage,
  readPage,
  removePage,
  takeDrafts,
  toAddress,
  writePage,
} from './store'

let root: string
let site: string
const at = (...parts: string[]) => path.join(site, ...parts)
const text = (...parts: string[]) => readFile(at(...parts), 'utf8')

async function send(title: string, body: string, source = 'C:/doc', format = 'norn-draft/1') {
  const folder = path.join(root, 'Drafts', `${Math.random()}`.slice(2))
  await mkdir(path.join(folder, 'pictures'), { recursive: true })
  await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#b33' } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '45/1 30/1 0/1' } })
    .jpeg()
    .toFile(path.join(folder, 'pictures', 'a.jpg'))
  await writeFile(path.join(folder, 'text.md'), body)
  const sentAt = new Date().toISOString()
  await writeFile(
    path.join(folder, 'draft.json'),
    JSON.stringify({ format, title, source, sentAt }),
  )
  await takeDrafts(root)
}
async function fill(id: string, fields: object = {}) {
  await writePage(root, {
    ...(await readPage(root, id))!,
    summary: 'A "line"',
    site: 's',
    ...fields,
  })
}
const state = async (id: string) =>
  stateOf(root, (await readPage(root, id))!, await listSites(root))

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'skuldr-pages-'))
  site = path.join(root, 'site')
  await mkdir(at('text'), { recursive: true })
  await writeFile(at('text', 'mine.md'), 'mine')
  await writeFile(at('.env'), 'SECRET=1')
  // "Online" is a copy of its text folder.
  await writeFile(
    at('publish.mjs'),
    `import { cpSync, existsSync, rmSync } from 'node:fs'
if (existsSync('fail')) { console.log('no network'); process.exit(3) }
if (process.env.SESSION_SECRET || process.env.NODE_ENV) process.exit(4)
rmSync('online', { recursive: true, force: true }); cpSync('text', 'online', { recursive: true })`,
  )
  await writeFile(
    at('preview.mjs'),
    `import { createServer } from 'node:http'; import { existsSync, readFileSync } from 'node:fs'
const s = createServer((q, r) => r.end(existsSync('.env') ? 'secret' : readFileSync('text/' + q.url.split('/')[2] + '.md')))
s.listen(0, '127.0.0.1', () => console.log('\\x1b[1mLocal\\x1b[0m http://127.0.0.1:\\x1b[1m' + s.address().port + '\\x1b[0m/'))`,
  )
  await writeFile(
    path.join(root, 'sites.json'),
    JSON.stringify([
      {
        id: 's',
        name: 'Site',
        url: 'https://s.test/',
        folder: site,
        text: 'text',
        pictures: 'public/p',
        picturesUrl: '/p',
        page: '/w/{address}/',
        preview: 'node preview.mjs',
        publish: 'node publish.mjs',
      },
    ]),
  )
  process.env.SESSION_SECRET = 'x'
})
afterEach(async () => {
  await stopPreview()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

describe('drafts', () => {
  it('become pages, and bring up to date the ones they came from', async () => {
    await send('Ünder the Light’s', 'one')
    const [page] = await listPages(root)
    expect(page).toMatchObject({ id: 'under-the-lights', title: 'Ünder the Light’s', summary: '' })
    await fill(page!.id, { title: 'Mine', address: 'mine-2' })
    await send('Renamed', 'two')
    await send('Ünder the Light’s', 'other', 'C:/other')
    expect((await listPages(root)).map((p) => [p.id, p.title])).toEqual([
      ['under-the-lights-2', 'Ünder the Light’s'],
      ['under-the-lights', 'Mine'],
    ])
    expect(await readFile(path.join(root, 'Pages/under-the-lights/text.md'), 'utf8')).toBe('two')
    expect(await readdir(path.join(root, 'Drafts'))).toEqual([])
  })

  it('stay where they are when they’re of a kind it doesn’t know', async () => {
    await send('T', 'x', 'C:/doc', 'norn-draft/2')
    expect(await listPages(root)).toEqual([])
    expect(await readdir(path.join(root, 'Drafts'))).toHaveLength(1)
  })
})

it('checks addresses', async () => {
  const form = { title: 'T', address: 'a-b', summary: '', date: '2027-01-02', site: 's' }
  expect(parsePage(form)).toEqual(form)
  for (const address of ['', '../x', 'a/b', 'A', 'a--b', '-a', 'a.md'])
    expect(() => parsePage({ ...form, address })).toThrow('address')
  expect(() => parsePage({ ...form, date: '2027-13-02' })).toThrow('date')
  expect(toAddress('…')).toBe('page')
  await expect(readPage(root, '../x')).rejects.toThrow('isn’t here')
})

describe('publishing', () => {
  beforeEach(async () => {
    await send('Light', 'Hi ![a](pictures/a.jpg)')
    await fill('light')
  })

  it('puts a page online, then its changes, then takes it down', async () => {
    expect(await state('light')).toBe('draft')
    expect(await publish(root, 'light')).toBe('https://s.test/w/light/')
    expect(await text('online', 'light.md')).toMatch(
      /^---\n#.*\ntitle: "Light"\nsummary: "A \\"line\\""\ndate: \d{4}-\d\d-\d\d\n---\n\nHi !\[a\]\(\/p\/light\/a\.jpg\)$/,
    )
    expect(await state('light')).toBe('published')

    await fill('light', { address: 'lights' })
    expect(await state('light')).toBe('changed')
    await publish(root, 'light')
    expect((await readdir(at('online'))).toSorted()).toEqual(['lights.md', 'mine.md'])
    expect(await readdir(at('public', 'p'))).toEqual(['lights'])

    await expect(removePage(root, 'light')).rejects.toThrow('off your site')
    await takeDown(root, 'light')
    expect(await readdir(at('online'))).toEqual(['mine.md'])
    expect(existsSync(at('public', 'p', 'lights'))).toBe(false)
    expect(await state('light')).toBe('draft')
    await removePage(root, 'light')
    expect(await listPages(root)).toEqual([])
  })

  it('leaves out where a picture was taken, and makes big ones smaller', async () => {
    const before = await sharp(path.join(root, 'Pages/light/pictures/a.jpg')).metadata()
    expect(before.exif).toBeDefined()
    await publish(root, 'light')
    const after = await sharp(at('public', 'p', 'light', 'a.jpg')).metadata()
    expect(after).toMatchObject({ width: 2000, height: 1000 })
    expect(after.exif).toBeUndefined()
  })

  it('puts everything back when the site doesn’t go online', async () => {
    await publish(root, 'light')
    const before = await text('text', 'light.md')
    await writeFile(at('fail'), '')
    await fill('light', { title: 'New', address: 'new' })
    await expect(publish(root, 'light')).rejects.toThrow('no network')
    await expect(takeDown(root, 'light')).rejects.toThrow('no network')
    expect(await text('text', 'light.md')).toBe(before)
    expect(await readdir(at('public', 'p', 'light'))).toEqual(['a.jpg'])
    expect((await readdir(at('text'))).toSorted()).toEqual(['light.md', 'mine.md'])
    expect((await readPage(root, 'light'))?.published?.address).toBe('light')
  })

  it('never writes over what isn’t its own', async () => {
    await fill('light', { address: 'mine' })
    await expect(publish(root, 'light')).rejects.toThrow('already has something')
    await expect(preview(root, 'light')).rejects.toThrow('already has something')
    expect(await text('text', 'mine.md')).toBe('mine')
  })

  it('previews in a copy, without the site’s secrets, and leaves the site alone', async () => {
    const url = await preview(root, 'light')
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/w\/light\/$/)
    expect(await (await fetch(url)).text()).toContain('title: "Light"')
    expect(await readdir(at('text'))).toEqual(['mine.md'])
    await stopPreview()
    await expect(fetch(url)).rejects.toThrow()
  })

  it('says what else would go online', async () => {
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', site, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args])
    git('init', '-q')
    git('add', '.')
    git('commit', '-qm', 'x')
    await publish(root, 'light')
    await rm(at('online'), { recursive: true })
    await writeFile(at('text', 'mine.md'), 'changed')
    const [s] = await listSites(root)
    expect(await otherChanges(s!, ['light'])).toEqual(['text/mine.md'])
  })
})
