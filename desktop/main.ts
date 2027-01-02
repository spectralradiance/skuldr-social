import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  screen,
  session,
  shell,
  utilityProcess,
  type UtilityProcess,
} from 'electron'
import { waitForBrowser } from './callback.ts'
import { shownPage } from './shownPage.ts'

/**
 * The desktop app: the web app's server, run on this computer for this window only, and the window.
 * The window has no more reach into the computer than a browser tab has, and no preload script.
 */
// Compiled to dist-desktop/, beside the web app in dist-server/.
const root = join(import.meta.dirname, '..')
const web = join(root, 'dist-server', 'apps', 'web')
/** Lets a test run on data of its own. */
const trial = process.env.SKULDR_USER_DATA

app.setName('Skuldr')
app.setPath('userData', trial ?? join(app.getPath('appData'), 'Skuldr'))
/** The user's own folder, not app data, so they can find it, copy it and back it up. */
const folder = trial ? join(trial, 'Records') : join(app.getPath('documents'), 'Skuldr')
const boundsFile = join(app.getPath('userData'), 'window.json')
/** Only the window knows it, so nothing else on the computer can use the server. */
const key = randomBytes(32).toString('hex')

let window: BrowserWindow | undefined
let server: UtilityProcess | undefined
let origin = ''
let quitting = false

// The database is one program's at a time.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', (_, argv) => {
    const page = shownPage(argv)
    if (page && origin) void window?.loadURL(origin + page)
    show()
  })
  app.on('window-all-closed', () => app.quit())
  // Once more, when the database has been closed.
  app.on('before-quit', (event) => {
    quitting = true
    if (!server) return
    event.preventDefault()
    const late = setTimeout(() => server?.kill(), 5000)
    server.once('exit', () => {
      clearTimeout(late)
      app.quit()
    })
    server.postMessage('close')
  })
  void app
    .whenReady()
    .then(start)
    .catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)))
} else app.quit()

async function start() {
  Menu.setApplicationMenu(menu())
  const callback = await waitForBrowser((query) => {
    void window?.loadURL(`${origin}/oauth/callback${query}`)
    show()
  })
  const port = await freePort()
  origin = `http://127.0.0.1:${port}`

  // Camera, location, notifications and the rest are refused.
  session.defaultSession.setPermissionRequestHandler((_, permission, done) =>
    done(permission === 'clipboard-sanitized-write'),
  )
  session.defaultSession.setPermissionCheckHandler(
    (_, permission) => permission === 'clipboard-sanitized-write',
  )
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: [`${origin}/*`] },
    ({ requestHeaders }, go) => go({ requestHeaders: { ...requestHeaders, 'x-skuldr-key': key } }),
  )

  await startServer(port, callback)
  open()
}

async function startServer(port: number, callback: string) {
  mkdirSync(folder, { recursive: true })
  // Only what it needs, so nothing set for other programs changes where the records go.
  const { DATABASE_URL: _, PUBLIC_URL: __, ALLOW_DEV_LOGIN: ___, ...env } = process.env
  const child = utilityProcess.fork(join(web, 'server.js'), [], {
    cwd: web,
    serviceName: 'Skuldr server',
    stdio: 'pipe',
    env: {
      ...env,
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      SKULDR_KEY: key,
      SKULDR_ORIGIN: origin,
      SKULDR_CALLBACK: callback,
      SESSION_SECRET: secret(),
      PGLITE_DIR: join(folder, 'Database'),
    },
  })
  server = child
  let said = ''
  for (const stream of [child.stdout, child.stderr])
    stream?.on('data', (data: Buffer) => {
      said = (said + data).slice(-2000)
      process.stderr.write(data)
    })
  child.once('exit', () => {
    server = undefined
    if (!quitting) fail(said || 'It stopped without saying why.')
  })

  for (let tries = 0; server && tries < 300; tries++) {
    const answer = await fetch(`${origin}/login`, { headers: { 'x-skuldr-key': key } }).catch(
      () => undefined,
    )
    if (answer?.ok) return
    if (answer && answer.status >= 500) break
    await new Promise((done) => setTimeout(done, 100))
  }
  if (!quitting) throw new Error(said || 'It took too long to start.')
}

function fail(why: string) {
  if (quitting) return
  quitting = true
  dialog.showErrorBox('Skuldr can’t go on', `Your records are as they were.\n\n${why}`)
  app.quit()
}

const freePort = () =>
  new Promise<number>((done, failed) => {
    const probe = createServer()
    probe.once('error', failed)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => done(port))
    })
  })

/** What seals the sign-in cookie, made the first time. Without it, you'd sign in each time. */
function secret(): string {
  const file = join(app.getPath('userData'), 'session-secret')
  try {
    const kept = readFileSync(file, 'utf8')
    if (kept.length >= 32) return kept
  } catch {
    // There's none yet.
  }
  const made = randomBytes(32).toString('hex')
  writeFileSync(file, made, { mode: 0o600 })
  return made
}

function show() {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

/** As tall as --bar in the page's styles. */
const BAR = 36
/** The page's own colour, which says whether the window's buttons are drawn in black or in white. */
let pageIsLight = false

const buttons = () => ({
  color: '#00000000',
  symbolColor: pageIsLight ? '#1d1b18' : '#e6e2da',
  height: Math.round(BAR * (window?.webContents.getZoomFactor() ?? 1)),
})

/** Macs have their own buttons, which stay as they are. */
async function drawButtons() {
  const shown = window
  const color = (await shown?.webContents
    .executeJavaScript('getComputedStyle(document.body).backgroundColor')
    .catch(() => '')) as string | undefined
  const [r, g, b] = (color?.match(/[\d.]+/g) ?? []).map(Number)
  if (r === undefined || g === undefined || b === undefined || shown?.isDestroyed()) return
  pageIsLight = r * 0.299 + g * 0.587 + b * 0.114 > 128
  if (process.platform !== 'darwin') shown?.setTitleBarOverlay(buttons())
}

const redraw = () => setTimeout(() => void drawButtons(), 100)

/** The size the window was last asked to be. */
let asked = { width: 1180, height: 860 }

function open() {
  const bounds = { ...asked, ...savedBounds() }
  asked = { width: bounds.width, height: bounds.height }
  const opened = new BrowserWindow({
    ...bounds,
    minWidth: 420,
    minHeight: 480,
    title: 'Skuldr',
    icon: join(root, 'desktop', 'icon.png'),
    backgroundColor: '#141412',
    show: false,
    autoHideMenuBar: true,
    // No title bar: the page's own bar moves the window.
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? { height: BAR } : buttons(),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  window = opened
  const { webContents } = opened
  opened.once('ready-to-show', () => opened.show())
  opened.on('close', saveBounds)
  opened.on('closed', () => (window = undefined))

  // Settings change the theme, and so does the system.
  webContents.on('did-finish-load', redraw)
  webContents.on('did-navigate-in-page', redraw)
  webContents.on('zoom-changed', redraw)
  opened.on('focus', redraw)

  // The web opens in the user's browser; the window only ever shows Skuldr.
  webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url)
    return { action: 'deny' }
  })
  webContents.on('will-navigate', (event) => {
    if (isOurs(event.url)) return
    event.preventDefault()
    openOutside(event.url)
  })
  webContents.on('will-redirect', (event) => {
    if (isOurs(event.url)) return
    event.preventDefault()
    openOutside(event.url)
    // That was the sign-in, if it's where you are.
    if (new URL(webContents.getURL()).pathname === '/login')
      void opened.loadURL(`${origin}/login?waiting`)
  })
  webContents.on('context-menu', (_, { editFlags, isEditable, selectionText }) => {
    if (!isEditable && !selectionText.trim()) return
    Menu.buildFromTemplate([
      ...(isEditable ? [{ role: 'cut' as const, enabled: editFlags.canCut }] : []),
      { role: 'copy', enabled: editFlags.canCopy },
      ...(isEditable ? [{ role: 'paste' as const, enabled: editFlags.canPaste }] : []),
      { role: 'selectAll' },
    ]).popup()
  })
  void opened.loadURL(origin + (shownPage(process.argv) ?? ''))
}

const isOurs = (url: string) => URL.canParse(url) && new URL(url).origin === origin

function openOutside(url: string) {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url)
}

/** Never seen, as the window has no title bar. It is there for its keys: zoom, reload, full screen. */
const menu = () =>
  Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'quit' }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'close' }] },
  ])

/** Where the window was last time, if that's still on a screen. */
function savedBounds(): Partial<Electron.Rectangle> {
  try {
    const b = JSON.parse(readFileSync(boundsFile, 'utf8')) as Electron.Rectangle
    if (![b.x, b.y, b.width, b.height].every(Number.isFinite)) return {}
    const area = screen.getDisplayMatching(b).workArea
    const seen =
      b.x < area.x + area.width &&
      b.x + b.width > area.x &&
      b.y >= area.y - 10 &&
      b.y < area.y + area.height
    return seen ? b : { width: b.width, height: b.height }
  } catch {
    return {}
  }
}

function saveBounds() {
  if (!window) return
  const bounds = window.getNormalBounds()
  // On a scaled screen, a window without a title bar opens a few pixels larger than it was asked
  // to. Saved as it is, it would grow each time.
  const same = (side: 'width' | 'height') => Math.abs(bounds[side] - asked[side]) <= 12
  if (same('width') && same('height')) Object.assign(bounds, asked)
  try {
    writeFileSync(boundsFile, JSON.stringify(bounds))
  } catch (e) {
    console.warn('Could not remember where the window was', e)
  }
}
