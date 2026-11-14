import { getDb, schema } from '@/db'

export async function upsertUser(u: {
  did: string
  handle: string | null
  displayName: string | null
  avatar: string | null
}) {
  const db = await getDb()
  await db
    .insert(schema.users)
    .values(u)
    .onConflictDoUpdate({
      target: schema.users.did,
      set: { handle: u.handle, displayName: u.displayName, avatar: u.avatar },
    })
}
