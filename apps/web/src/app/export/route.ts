import { listContacts } from '@/lib/contacts'
import { listSubscriptions } from '@/lib/feeds/service'
import { currentUser } from '@/lib/session'

// Everything this instance stores about the user that isn't already in their PDS.
export async function GET() {
  const user = await currentUser()
  if (!user) return new Response('Unauthorized', { status: 401 })
  const [subscriptions, contacts] = await Promise.all([
    listSubscriptions(user.did, { all: true }),
    listContacts(user.did),
  ])
  const body = {
    exportedAt: new Date().toISOString(),
    // Was rhyza-export/1 before the rename; an importer should accept both.
    format: 'skuldr-export/1',
    account: { did: user.did, handle: user.handle },
    settings: user.settings,
    tags: [...new Set(subscriptions.flatMap((s) => s.tags))].toSorted(),
    subscriptions: subscriptions.map((s) => ({
      kind: s.kind,
      url: s.url,
      title: s.customTitle ?? s.title,
      siteUrl: s.siteUrl,
      tags: s.tags,
    })),
    contacts: contacts.map(({ name, emails, links, tags }) => ({ name, emails, links, tags })),
  }
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': 'attachment; filename="skuldr-export.json"',
    },
  })
}
