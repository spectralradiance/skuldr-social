import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import * as schema from './schema'

export type DB = NodePgDatabase<typeof schema>

const migrationsFolder = path.join(process.cwd(), 'drizzle')

async function connect(): Promise<DB> {
  const url = process.env.DATABASE_URL
  if (url) {
    const { drizzle } = await import('drizzle-orm/node-postgres')
    const { migrate } = await import('drizzle-orm/node-postgres/migrator')
    const db = drizzle(url, { schema })
    await migrate(db, { migrationsFolder })
    return db
  }

  // Zero-setup dev database: embedded Postgres (WASM) persisted to ./.data.
  // Single-process only, so the background worker can't share it; in dev,
  // feeds refresh on demand from the web process instead.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is required in production')
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')
  const { migrate } = await import('drizzle-orm/pglite/migrator')
  const dataDir = path.join(process.cwd(), '.data')
  await mkdir(dataDir, { recursive: true })
  const client = new PGlite(path.join(dataDir, 'pglite'))
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder })
  return db as unknown as DB
}

// Cached on globalThis so Next.js hot reloads reuse one connection.
const g = globalThis as unknown as { __rhyzaDb?: Promise<DB> }

export function getDb(): Promise<DB> {
  g.__rhyzaDb ??= connect().catch((err) => {
    g.__rhyzaDb = undefined
    throw err
  })
  return g.__rhyzaDb
}

export { schema }
