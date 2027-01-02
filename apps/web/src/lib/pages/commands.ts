import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, rm, symlink, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import type { Site } from './sites'
import { PageError } from './store'

/** Runs a site's own commands. */

/** Skuldr's server's own settings, which would change how the site's tools work. */
const OURS =
  /^(?:SKULDR_|PGLITE_DIR$|SESSION_SECRET$|PORT$|HOSTNAME$|NODE_ENV$|ELECTRON_|NEXT_|__NEXT)/

function start(command: string, folder: string) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OURS.test(name)))
  return spawn(command, {
    cwd: folder,
    // The type wants NODE_ENV, which is the one to leave out.
    env: { ...env, NO_COLOR: '1' } as unknown as NodeJS.ProcessEnv,
    shell: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })
}

/** With everything it started. */
async function stop(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null) return
  const ended = new Promise<void>((done) => child.once('exit', () => done()))
  if (process.platform === 'win32')
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
  else process.kill(-child.pid)
  await Promise.race([ended, new Promise((late) => setTimeout(late, 3000))])
}

function listen(child: ChildProcess, heard: (all: string) => void = () => {}) {
  let said = ''
  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (data: Buffer) => {
      said = stripVTControlCharacters(said + data.toString()).slice(-20_000)
      heard(said)
    })
  return () => said.trim().split('\n').slice(-12).join('\n')
}

const MINUTES = 5

/** Resolves when it has put the site online. */
export async function publishSite(site: Site) {
  const child = start(site.publish, site.folder)
  const last = listen(child)
  const late = setTimeout(() => void stop(child), MINUTES * 60_000)
  const code = await new Promise<number | null>((done) => {
    child.once('error', () => done(-1))
    child.once('close', done)
  }).finally(() => clearTimeout(late))
  if (code !== 0) throw new PageError(`The site didn’t go online. It said:\n${last()}`)
}

interface Preview {
  child: ChildProcess
  url: string
}
const g = globalThis as unknown as { skuldrPreview?: Preview }

export async function stopPreview() {
  const preview = g.skuldrPreview
  g.skuldrPreview = undefined
  if (preview) await stop(preview.child)
}

/** Its link to the site's packages goes first, so that this never reaches the packages themselves. */
async function clear(copy: string) {
  await unlink(path.join(copy, 'node_modules')).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'ENOENT') throw err
  })
  await rm(copy, { recursive: true, force: true })
}

/** What a site's tools make, and what has no business in a copy. */
const LEFT_OUT = /^(?:node_modules|dist|\.git|\.astro|\.wrangler|\.env.*)$/

/**
 * Opens the site on this computer with something in it that isn't published, put there by `add`. It's
 * a copy of the site, so the real one never holds anything that isn't meant to go online.
 */
export async function previewSite(site: Site, add: (folder: string) => Promise<void>) {
  await stopPreview()
  const copies = path.join(tmpdir(), 'skuldr-preview')
  await mkdir(copies, { recursive: true })
  // Earlier ones. One that's still in use, by a preview that outlived Skuldr, waits for next time.
  for (const name of await readdir(copies)) await clear(path.join(copies, name)).catch(() => {})
  const copy = await mkdtemp(path.join(copies, `${site.id}-`))
  const packages = path.join(copy, 'node_modules')
  for (const name of await readdir(site.folder))
    if (!LEFT_OUT.test(name))
      await cp(path.join(site.folder, name), path.join(copy, name), { recursive: true })
  if (existsSync(path.join(site.folder, 'node_modules')))
    await symlink(path.join(site.folder, 'node_modules'), packages, 'junction')
  await add(copy)

  const child = start(site.preview, copy)
  const url = await new Promise<string>((done, fail) => {
    const last = listen(child, (said) => {
      const found = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d+/.exec(said)
      if (found) done(found[0])
    })
    const ended = () => fail(new PageError(`The preview didn’t start. It said:\n${last()}`))
    child.once('error', ended)
    child.once('close', ended)
    setTimeout(ended, 60_000).unref()
  }).catch(async (err: unknown) => {
    await stop(child)
    throw err
  })
  g.skuldrPreview = { child, url }
  return url
}
