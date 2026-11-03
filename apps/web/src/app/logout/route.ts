import { NextResponse } from 'next/server'
import { getOAuthClient } from '@/lib/oauth'
import { getSession } from '@/lib/session'
import { origin } from '@/lib/env'

export async function POST() {
  const session = await getSession()
  if (session.did) {
    const client = await getOAuthClient()
    await client.revoke(session.did).catch(() => {})
  }
  session.destroy()
  return NextResponse.redirect(`${origin()}/login`, 303)
}
