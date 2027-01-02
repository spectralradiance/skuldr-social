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

  // Embedded Postgres (WASM) with zero setup: ./.data in dev, or PGLITE_DIR for a
  // single-machine instance in production. Single-process only, so the background
  // worker can't share it; feeds refresh on demand from the web process instead.
  const dataDir =
    process.env.PGLITE_DIR ??
    (process.env.NODE_ENV === 'production' ? null : path.join(process.cwd(), '.data', 'pglite'))
  if (!dataDir) {
    throw new Error(
      'Production needs DATABASE_URL (Postgres), or PGLITE_DIR for a single-machine instance',
    )
  }
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')
  const { migrate } = await import('drizzle-orm/pglite/migrator')
  await mkdir(path.dirname(dataDir), { recursive: true })
  const client = new PGlite(dataDir)
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder })
  return db as unknown as DB
}

// Cached on globalThis so Next.js hot reloads reuse one connection.
const g = globalThis as unknown as { skuldrDb?: Promise<DB> }

export function getDb(): Promise<DB> {
  g.skuldrDb ??= connect().catch((err) => {
    g.skuldrDb = undefined
    throw err
  })
  return g.skuldrDb
}

/** For the embedded database, which is this process's own. */
export async function closeDb() {
  const db = (await g.skuldrDb?.catch(() => undefined)) as
    { $client?: { close?: () => Promise<void> } } | undefined
  await db?.$client?.close?.()
}

export { schema }
