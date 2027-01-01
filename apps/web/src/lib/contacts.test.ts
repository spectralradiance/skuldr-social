import { PGlite } from '@electric-sql/pglite'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { schema, type DB } from '@/db'

const db = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('@/db', async (original) => ({
  ...(await original<typeof import('@/db')>()),
  getDb: () => Promise.resolve(db.current),
}))

const { deleteContact, listContacts, parseContact, saveContact } = await import('./contacts')
const { listTags } = await import('./feeds/service')

const blank = { name: 'Ada', emails: '', links: '', tags: '' }

describe('what is typed in the form', () => {
  it('is split into emails, links and tags', () => {
    expect(
      parseContact({
        name: ' Ada ',
        emails: 'ada@example.com\n\nada@work.example, ada@example.com',
        links: 'instagram.com/ada\n@ada@mastodon.example, https://ada.example/a,b',
        tags: '#friend, poetry,friend',
      }),
    ).toEqual({
      name: 'Ada',
      emails: ['ada@example.com', 'ada@work.example'],
      links: [
        'https://instagram.com/ada',
        'https://mastodon.example/@ada',
        'https://ada.example/a,b',
      ],
      tags: ['friend', 'poetry'],
    })
  })

  it.each(['javascript:alert(1)', 'data:text/html,x', '@ada', 'ada@example.com', 'two words'])(
    'is not a link: %s',
    (links) => expect(() => parseContact({ ...blank, links })).toThrow('isn’t a web address'),
  )

  it('needs a name, and real email addresses', () => {
    expect(() => parseContact({ ...blank, name: ' ' })).toThrow('Enter a name.')
    expect(() => parseContact({ ...blank, emails: 'ada' })).toThrow('isn’t an email address')
  })
})

describe('contacts', () => {
  const [me, other] = ['did:plc:me', 'did:plc:other']
  let client: PGlite
  let local: DB

  beforeAll(async () => {
    client = new PGlite()
    local = drizzle(client, { schema }) as unknown as DB
    await migrate(local as never, { migrationsFolder: path.join(process.cwd(), 'drizzle') })
    db.current = local
    await local.insert(schema.users).values([{ did: me }, { did: other }])
  }, 30_000)
  afterAll(() => client.close())

  it('are seen, changed and deleted only by the person whose they are', async () => {
    await saveContact(me, null, parseContact({ ...blank, tags: 'friend' }))
    const [ada] = await listContacts(me)
    expect(ada).toMatchObject({ name: 'Ada', tags: ['friend'] })

    expect(await listContacts(other)).toEqual([])
    await expect(saveContact(other, ada.id, parseContact(blank))).rejects.toThrow('isn’t here')
    await deleteContact(other, ada.id)
    expect(await listContacts(me)).toEqual([ada])

    await saveContact(me, ada.id, parseContact({ ...blank, name: 'Ada L' }))
    expect((await listContacts(me)).map((c) => c.name)).toEqual(['Ada L'])
    await deleteContact(me, ada.id)
    expect(await listContacts(me)).toEqual([])
  })

  it('keep their tags off the feed, and go when the account does', async () => {
    await saveContact(other, null, parseContact({ ...blank, tags: 'friend' }))
    expect(await listTags(other)).toEqual([])
    await local.delete(schema.users).where(eq(schema.users.did, other))
    expect(await local.select().from(schema.contacts)).toEqual([])
  })
})
