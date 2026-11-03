import { refreshStaleFeeds } from '@/lib/feeds/service'

// Background feed fetcher. Runs as its own container alongside the web app and
// shares the Postgres database. Each pass only touches feeds that are due.
const TICK_MS = 60_000

if (!process.env.DATABASE_URL) {
  console.error('The worker needs DATABASE_URL (Postgres). In dev, feeds refresh from the web process instead.')
  process.exit(1)
}

let stopping = false
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => (stopping = true))

while (!stopping) {
  const started = Date.now()
  try {
    const n = await refreshStaleFeeds({ limit: 200 })
    if (n) console.log(`refreshed ${n} feeds in ${Date.now() - started}ms`)
  } catch (err) {
    console.error('refresh pass failed', err)
  }
  await new Promise((r) => setTimeout(r, Math.max(1000, TICK_MS - (Date.now() - started))))
}
process.exit(0)
