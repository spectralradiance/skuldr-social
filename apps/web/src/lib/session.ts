import { getIronSession } from 'iron-session'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { desktop, env } from './env'
import { getDb, schema } from '@/db'

type SessionData = { did?: string }

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), {
    // Was rhyza_sid before the rename, so everyone signs in once more.
    cookieName: 'skuldr_sid',
    password: env.sessionSecret,
    // The desktop app's window is only its owner's, so it stays signed in for a year.
    ...(desktop && { ttl: 365 * 24 * 60 * 60 }),
    cookieOptions: {
      // The desktop app's server is on this computer, over plain HTTP.
      secure: env.isProd && !desktop,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    },
  })
}

export async function currentUser() {
  const session = await getSession()
  if (!session.did) return null
  const db = await getDb()
  const [user] = await db.select().from(schema.users).where(eq(schema.users.did, session.did))
  return user ?? null
}

export async function requireUser() {
  const user = await currentUser()
  if (!user) redirect('/login')
  return user
}
