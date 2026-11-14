import { NextResponse } from 'next/server'
import { resolvePds } from '@/lib/atproto/identity'
import { currentUser } from '@/lib/session'

// The repo (posts, profile, records) lives on the user's PDS, not here, so
// send them straight to the PDS's public CAR export.
export async function GET() {
  const user = await currentUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const pds = await resolvePds(user.did).catch(() => null)
  if (!pds) return new Response("Couldn't find your PDS for this account.", { status: 404 })
  return NextResponse.redirect(
    `${pds}/xrpc/com.atproto.sync.getRepo?did=${encodeURIComponent(user.did)}`,
  )
}
