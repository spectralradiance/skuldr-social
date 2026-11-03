import { NextResponse, type NextRequest } from 'next/server'
import { suggestSources } from '@/lib/directory'
import { currentUser } from '@/lib/session'

export async function GET(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 100)
  return NextResponse.json({ suggestions: await suggestSources(q) })
}
