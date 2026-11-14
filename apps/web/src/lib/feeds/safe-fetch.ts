import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

// Users hand us arbitrary URLs and the server fetches them, so refuse anything
// that points into the instance's own network (SSRF). DNS is re-checked on
// every redirect hop. A DNS-rebinding race between check and connect remains;
// deployments that care should also restrict egress at the network level.

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 15_000
const MAX_REDIRECTS = 5

function isPrivateV4(ip: string) {
  const [a, b] = ip.split('.').map(Number)
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isPrivateIp(ip: string) {
  if (isIP(ip) === 4) return isPrivateV4(ip)
  const lower = ip.toLowerCase()
  if (lower.startsWith('::ffff:')) return isPrivateV4(lower.slice(7))
  return (
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80') ||
    lower.startsWith('ff')
  )
}

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error('Only http(s) URLs are allowed')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error('That address is not publicly reachable')
  }
  return url
}

export type SafeResponse = {
  status: number
  url: string
  headers: Headers
  body: string
}

export async function safeFetch(
  raw: string,
  headers: Record<string, string> = {},
): Promise<SafeResponse> {
  let current = raw
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const url = await assertPublicUrl(current)
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'user-agent': 'SkuldrSocial/0.1 (+https://github.com/spectralradiance/skuldr-social)',
        ...headers,
      },
    })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location')!, url).toString()
      continue
    }
    return {
      status: res.status,
      url: url.toString(),
      headers: res.headers,
      body: await readCapped(res),
    }
  }
  throw new Error('Too many redirects')
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      throw new Error('Response too large')
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}
