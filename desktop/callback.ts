import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Waits on this computer for the browser to come back from signing in, and hands on what it brings
 * (the query of its address). That's worth nothing by itself: the server checks it against the
 * sign-in that it began.
 */
export async function waitForBrowser(back: (query: string) => void): Promise<string> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const known = req.method === 'GET' && url.pathname === '/callback'
    const sent = known && url.searchParams.has('state')
    res.writeHead(sent ? 200 : 404, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      // The address has the sign-in in it.
      'referrer-policy': 'no-referrer',
      'cache-control': 'no-store',
    })
    res.end(page(sent ? 'You can close this page and go back to Skuldr.' : 'Nothing here.'))
    if (sent) back(url.search)
  })
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', done)
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`
}

const page = (text: string) => `<!doctype html><html lang="en"><meta charset="utf-8">
<title>Skuldr</title><style>:root{color-scheme:light dark}body{font:18px system-ui;display:grid;
place-items:center;min-height:90vh;margin:0}</style><p>${text}</p></html>`
