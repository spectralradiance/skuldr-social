import { and, asc, eq, sql } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import { normalizeTags } from './feeds/service'

const { contacts } = schema

/** Something to tell the person about what they entered. */
export class ContactError extends Error {}

export type ContactInput = { name: string; emails: string[]; links: string[]; tags: string[] }

const MAX_LENGTH = 300
const MAX_ENTRIES = 30

/** The entries of a field, one per line or with commas between. */
function split(text: string, between = /[\n,]/) {
  return [
    ...new Set(
      text
        .split(between)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ]
}

const isHost = /^[a-z\d-]+(\.[a-z\d-]+)+$/

/** A web address as typed, such as instagram.com/name, or a Mastodon @name@server. */
function toLink(typed: string) {
  const mastodon = /^@([\w.-]+)@([\w.-]+\.[a-z]{2,})$/i.exec(typed)
  if (mastodon) return `https://${mastodon[2]}/@${mastodon[1]}`
  const url = URL.parse(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`)
  // Web pages only, so a link can't run a script; and an email address parses as a username.
  if (!url || !/^https?:$/.test(url.protocol) || !isHost.test(url.hostname) || url.username) {
    throw new ContactError(`“${typed}” isn’t a web address. Use one like instagram.com/name.`)
  }
  return url.href
}

/** Checks what was typed in the form. Throws a ContactError to show. */
export function parseContact(form: {
  name: string
  emails: string
  links: string
  tags: string
}): ContactInput {
  const name = form.name.trim()
  if (!name) throw new ContactError('Enter a name.')
  const emails = split(form.emails)
  const typedLinks = split(form.links, /\n|,\s|,$/) // An address can have a comma in it.
  const tags = normalizeTags(split(form.tags))
  if ([name, ...emails, ...typedLinks, ...tags].some((s) => s.length > MAX_LENGTH)) {
    throw new ContactError(`Keep each entry under ${MAX_LENGTH} characters.`)
  }
  if (emails.length > MAX_ENTRIES || typedLinks.length > MAX_ENTRIES) {
    throw new ContactError(`Up to ${MAX_ENTRIES} emails and ${MAX_ENTRIES} links each.`)
  }
  const wrong = emails.find((e) => !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e))
  if (wrong) throw new ContactError(`“${wrong}” isn’t an email address.`)
  return { name, emails, links: [...new Set(typedLinks.map(toLink))], tags }
}

export async function listContacts(userDid: string) {
  const db = await getDb()
  return db
    .select({
      id: contacts.id,
      name: contacts.name,
      emails: contacts.emails,
      links: contacts.links,
      tags: contacts.tags,
    })
    .from(contacts)
    .where(eq(contacts.userDid, userDid))
    .orderBy(asc(sql`lower(${contacts.name})`), asc(contacts.id))
}

export type Contact = Awaited<ReturnType<typeof listContacts>>[number]

/** Adds a contact, or changes the one with this id if it is this person's. */
export async function saveContact(userDid: string, id: number | null, contact: ContactInput) {
  const db = await getDb()
  if (id === null) {
    await db.insert(contacts).values({ ...contact, userDid })
    return
  }
  const changed = await db
    .update(contacts)
    .set({ ...contact, updatedAt: new Date() })
    .where(and(eq(contacts.id, id), eq(contacts.userDid, userDid)))
    .returning({ id: contacts.id })
  if (!changed.length) throw new ContactError('That contact isn’t here any more.')
}

export async function deleteContact(userDid: string, id: number) {
  const db = await getDb()
  await db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.userDid, userDid)))
}
