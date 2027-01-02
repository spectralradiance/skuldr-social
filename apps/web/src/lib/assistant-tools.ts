import { findByWords, type Tool } from '@norn-apps/ai-core'
import { desc, eq, sql } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import { listContacts } from './contacts'
import { listFilters } from './feeds/filters'
import { getTimeline, listSubscriptions, type TimelineItem } from './feeds/service'
import { postPath } from './post-uri'

/** Without what's empty. */
const said = (...parts: (string | null | undefined)[]) => parts.map((p) => p ?? undefined)
const json = (value: unknown) => JSON.stringify(value, null, 1)
const text = (description: string) => ({ type: 'string', description }) as const
/** Posts looked through, newest first. */
const MOST_POSTS = 5000

/** Skuldr opens these pages; see desktop/shownPage.ts. */
const at = (path: string) => `norn://skuldr/${encodeURIComponent(path.replace(/^\//, ''))}`

/** Whoever signed in last. Another of the user's accounts is never mixed in with it. */
async function whose() {
  const db = await getDb()
  const { oauthSessions, users } = schema
  const [user] = await db
    .select({ did: users.did })
    .from(users)
    .leftJoin(oauthSessions, eq(oauthSessions.sub, users.did))
    .orderBy(sql`${oauthSessions.updatedAt} desc nulls last`, desc(users.createdAt))
    .limit(1)
  return user?.did
}

const post = (p: TimelineItem) => ({
  link: at(postPath(p.uri)),
  by: p.name,
  handle: p.handle ?? undefined,
  posted: p.publishedAt.toISOString().slice(0, 10),
  text: p.summary ?? '',
  shares: p.link ? { title: p.link.title, address: p.link.url } : undefined,
  pictures: p.images.map((i) => i.alt).filter(Boolean),
})
const person = (p: Awaited<ReturnType<typeof listSubscriptions>>[number]) => ({
  name: p.customTitle ?? p.title ?? p.handle,
  handle: p.handle ?? undefined,
  profile: `https://bsky.app/profile/${p.handle ?? p.url}`,
  tags: p.tags,
})
/** Without the email addresses, which only Skuldr itself shows. */
const contact = (c: Awaited<ReturnType<typeof listContacts>>[number]) => ({
  link: at('contacts'),
  name: c.name,
  tags: c.tags,
  addresses: c.links,
  hasEmail: c.emails.length > 0,
})

const isTagged = (tag: unknown) => (of: { tags: string[] }) =>
  !tag || of.tags.some((t) => t.toLowerCase() === String(tag).trim().toLowerCase())

/** What an assistant can look up in Skuldr. Nothing here changes, posts or fetches anything. */
export function skuldrTools(): Tool[] {
  /** With the user's own filters, so what they've muted stays so. */
  const posts = async (did: string) =>
    getTimeline(did, {
      filters: await listFilters(did, { enabledOnly: true }),
      limit: MOST_POSTS,
    })
  const signedIn = async () => {
    const did = await whose()
    if (!did) throw new Error('Nobody has signed in to Skuldr yet, so there’s nothing in it.')
    return did
  }

  return [
    {
      name: 'search',
      description: 'Looks for words in the people followed, their posts, and contacts.',
      input: {
        type: 'object',
        properties: { words: text('One or two plain words') },
        required: ['words'],
      },
      run: async ({ words }) => {
        const did = await signedIn()
        const [all, people, contacts] = [
          await posts(did),
          await listSubscriptions(did),
          await listContacts(did),
        ]
        const query = String(words)
        const inPosts = findByWords(
          all,
          (p) => said(p.summary, p.link?.title, p.link?.description, ...p.categories),
          query,
        )
        const inPeople = findByWords(
          people,
          (p) => said(p.customTitle, p.title, p.handle, ...p.tags),
          query,
        )
        const inContacts = findByWords(contacts, (c) => [c.name, ...c.tags, ...c.links], query)
        return {
          summary: `Looked in Skuldr for “${query}”`,
          content: json({
            found: {
              posts: inPosts.length,
              people: inPeople.length,
              contacts: inContacts.length,
            },
            posts: inPosts.slice(0, 8).map((f) => post(f.thing)),
            people: inPeople.slice(0, 8).map((f) => person(f.thing)),
            contacts: inContacts.slice(0, 8).map((f) => contact(f.thing)),
          }),
        }
      },
    },
    {
      name: 'latest_posts',
      description: 'The newest posts on Bluesky by the people the user follows in Skuldr.',
      input: {
        type: 'object',
        properties: {
          by: text('Only by this person, by name or handle'),
          tag: text('Only by people with this tag'),
          limit: { type: 'integer', description: 'How many, up to 30' },
        },
      },
      run: async ({ by, tag, limit }) => {
        const did = await signedIn()
        const tagged = new Set(
          (await listSubscriptions(did)).filter(isTagged(tag)).map((s) => s.handle ?? s.url),
        )
        const wanted = String(by ?? '')
          .trim()
          .replace(/^@/, '')
          .toLowerCase()
        const found = (await posts(did)).filter(
          (p) =>
            (!tag || tagged.has(p.handle ?? '')) &&
            (p.name.toLowerCase().includes(wanted) || p.handle?.toLowerCase().includes(wanted)),
        )
        return {
          summary: 'Read the newest posts in Skuldr',
          content: json(found.slice(0, Math.min(30, Math.max(1, Number(limit) || 12))).map(post)),
        }
      },
    },
    {
      name: 'list_people',
      description: 'The people on Bluesky the user follows in Skuldr, with the user’s tags.',
      input: { type: 'object', properties: { tag: text('Only those with this tag') } },
      run: async ({ tag }) => ({
        summary: 'Looked through the people in Skuldr',
        content: json(
          (await listSubscriptions(await signedIn())).filter(isTagged(tag)).map(person),
        ),
      }),
    },
    {
      name: 'list_contacts',
      description: 'The user’s private address book. Email addresses are kept back.',
      input: { type: 'object', properties: { tag: text('Only those with this tag') } },
      run: async ({ tag }) => ({
        summary: 'Looked through the contacts in Skuldr',
        content: json((await listContacts(await signedIn())).filter(isTagged(tag)).map(contact)),
      }),
    },
  ]
}
