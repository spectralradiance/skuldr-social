import { Agent } from '@atproto/api'
import { NextResponse, type NextRequest } from 'next/server'
import { getOAuthClient } from '@/lib/oauth'
import { getSession } from '@/lib/session'
import { origin } from '@/lib/env'
import { upsertUser } from '@/lib/users'

export async function GET(req: NextRequest) {
  try {
    const client = await getOAuthClient()
    const { session: oauthSession } = await client.callback(req.nextUrl.searchParams)
    const agent = new Agent(oauthSession)
    const profile = await agent.getProfile({ actor: oauthSession.did }).catch(() => null)
    await upsertUser({
      did: oauthSession.did,
      handle: profile?.data.handle ?? null,
      displayName: profile?.data.displayName ?? null,
      avatar: profile?.data.avatar ?? null,
    })

    const session = await getSession()
    session.did = oauthSession.did
    await session.save()
    return NextResponse.redirect(`${origin()}/`, 303)
  } catch (err) {
    console.error('oauth callback failed', err)
    return NextResponse.redirect(`${origin()}/login?error=callback`, 303)
  }
}
