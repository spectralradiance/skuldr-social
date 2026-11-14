import { NextResponse } from 'next/server'
import { env, origin } from '@/lib/env'
import { getSession } from '@/lib/session'
import { upsertUser } from '@/lib/users'

const DEV_DID = 'did:example:local-test-user'

// Lets contributors try the UI without a Bluesky account. Disabled in
// production and unless ALLOW_DEV_LOGIN=1.
export async function POST() {
  if (!env.allowDevLogin) return new NextResponse('Not found', { status: 404 })
  await upsertUser({
    did: DEV_DID,
    handle: 'test.local',
    displayName: 'Local test user',
    avatar: null,
  })
  const session = await getSession()
  session.did = DEV_DID
  await session.save()
  return NextResponse.redirect(`${origin()}/`, 303)
}
