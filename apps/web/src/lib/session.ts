import { getIronSession } from 'iron-session'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { env } from './env'
import { getDb, schema } from '@/db'

type SessionData = { did?: string }

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), {
    // Was rhyza_sid before the rename, so everyone signs in once more.
    cookieName: 'skuldr_sid',
    password: env.sessionSecret,
    cookieOptions: {
      secure: env.isProd,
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
