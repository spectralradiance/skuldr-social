import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { serveTools } from '@norn-apps/ai-core/node'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { schema, type DB } from './db'
import { skuldrTools } from './lib/assistant-tools'
import { copyOfDatabase } from './lib/database-copy'

/**
 * Lets an assistant on this computer look things up in Skuldr, whether it's open or not.
 * Gjallarhorn (norns-kit/installer) starts it with the system's folders as its argument, asks over
 * its input and output, and ends it. It only reads, from a copy of the database in its memory.
 * Compiled to dist-desktop/ by desktop/run.ts.
 */
const { documents } = JSON.parse(process.argv[2]!) as { documents: string }
const trial = process.env.SKULDR_USER_DATA
const folder = join(trial ? join(trial, 'Records') : join(documents, 'Skuldr'), 'Database')

async function open(): Promise<DB> {
  const client = await PGlite.create({
    // Before Skuldr has first been opened, there's none.
    loadDataDir: existsSync(folder) ? await copyOfDatabase(folder) : undefined,
  })
  const db = drizzle(client, { schema })
  // Only the copy is brought up to this version.
  await migrate(db, {
    migrationsFolder: join(import.meta.dirname, '..', 'dist-server', 'apps', 'web', 'drizzle'),
  })
  return db as unknown as DB
}

/** Where db/index.ts keeps the one that's open. It's read once something is asked. */
const kept = globalThis as unknown as { skuldrDb?: Promise<DB> }

await serveTools({
  app: 'skuldr',
  version: '0.1.0',
  instructions:
    'The people the user follows on Bluesky and their posts, and the user’s private contacts.',
  tools: skuldrTools().map((tool) => ({
    ...tool,
    run: async (input) => {
      // If the database was being written just as it was copied, once more.
      kept.skuldrDb ??= open().catch(open)
      return tool.run(input)
    },
  })),
})
