import { setTimeout as sleep } from 'node:timers/promises'
import { refreshStaleFeeds } from '@/lib/feeds/service'

// Background fetcher of people's posts. Runs as its own container alongside the web app and
// shares the Postgres database. Each pass only touches accounts that are due.
const TICK_MS = 60_000

if (!process.env.DATABASE_URL) {
  console.error(
    'The worker needs DATABASE_URL (Postgres). In dev, feeds refresh from the web process instead.',
  )
  process.exit(1)
}

// A stop signal also cuts the wait short, so the container exits well inside Docker's
// grace period instead of being killed mid-sleep.
const stop = new AbortController()
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => stop.abort())

while (!stop.signal.aborted) {
  const started = Date.now()
  try {
    const n = await refreshStaleFeeds({ limit: 200 })
    if (n) console.log(`refreshed ${n} accounts in ${Date.now() - started}ms`)
  } catch (err) {
    console.error('refresh pass failed', err)
  }
  const wait = Math.max(1000, TICK_MS - (Date.now() - started))
  await sleep(wait, undefined, { signal: stop.signal }).catch(() => {})
}
process.exit(0)
