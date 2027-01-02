import { NextResponse, type NextRequest } from 'next/server'
import { desktop } from '@/lib/env'

/**
 * The desktop app's server can be reached by anything on the computer, a page in the browser
 * included, so it answers only its own window, which sends the key it was started with.
 */
export function proxy(req: NextRequest) {
  if (desktop && req.headers.get('x-skuldr-key') !== desktop.key)
    return new NextResponse('Forbidden', { status: 403 })
  return NextResponse.next()
}
