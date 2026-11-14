import { NextResponse, type NextRequest } from 'next/server'
import { getOAuthClient, OAUTH_SCOPE } from '@/lib/oauth'
import { origin } from '@/lib/env'

export async function POST(req: NextRequest) {
  const form = await req.formData()
  const handle = String(form.get('handle') ?? '')
    .trim()
    .replace(/^@/, '')
  if (!handle) return NextResponse.redirect(`${origin()}/login?error=missing`, 303)

  try {
    const client = await getOAuthClient()
    const url = await client.authorize(handle, { scope: OAUTH_SCOPE, signal: req.signal })
    return NextResponse.redirect(url, 303)
  } catch (err) {
    console.error('oauth authorize failed', err)
    return NextResponse.redirect(`${origin()}/login?error=resolve`, 303)
  }
}
