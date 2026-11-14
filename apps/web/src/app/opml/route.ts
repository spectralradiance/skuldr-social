import { buildOpml } from '@/lib/feeds/opml'
import { listSubscriptions } from '@/lib/feeds/service'
import { currentUser } from '@/lib/session'

export async function GET() {
  const user = await currentUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const subs = await listSubscriptions(user.did)
  const xml = buildOpml(
    `Skuldr subscriptions for @${user.handle ?? user.did}`,
    subs.map((s) => ({
      title: s.customTitle ?? s.title,
      // Bluesky accounts export as their public RSS feed so other readers can use them.
      xmlUrl: s.kind === 'bsky_author' ? `https://bsky.app/profile/${s.url}/rss` : s.url,
      htmlUrl: s.siteUrl,
      tags: s.tags,
    })),
  )
  return new Response(xml, {
    headers: {
      'content-type': 'text/x-opml; charset=utf-8',
      'content-disposition': 'attachment; filename="skuldr-subscriptions.opml"',
    },
  })
}
