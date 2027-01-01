'use server'

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import { getDb, schema } from '@/db'
import type { FilterField, FilterOp, Layout } from '@/db/schema'
import {
  createFilter,
  deleteFilter,
  FILTER_FIELDS,
  FILTER_OPS,
  setFilterEnabled,
} from '@/lib/feeds/filters'
import { getBskyFollows } from '@/lib/feeds/bsky'
import { likePost, PostError, replyToPost, unlikePost } from '@/lib/feeds/posts'
import {
  addSubscription,
  normalizeTags,
  refreshStaleFeeds,
  removeSubscription,
  setSubscriptionTags,
} from '@/lib/feeds/service'
import { getUserAgent } from '@/lib/agent'
import { toAppearance } from '@/lib/appearance'
import { ContactError, deleteContact, parseContact, saveContact } from '@/lib/contacts'
import { addPeople } from '@/lib/people'
import { isPostUri } from '@/lib/post-uri'
import { requireUser } from '@/lib/session'

export type ActionState = { ok?: string; error?: string }

export async function addPersonAction(form: FormData) {
  const user = await requireUser()
  const did = String(form.get('did') ?? '')
  if (!/^did:(plc|web):[\w.:%-]+$/.test(did)) return
  await addSubscription(user.did, did)
  revalidatePath('/', 'layout')
}

/** Everyone the user follows on Bluesky, looked up again here rather than sent by the page. */
export async function addAllFollowsAction() {
  const user = await requireUser()
  await addPeople(user.did, await getBskyFollows(user.did))
  after(() => refreshStaleFeeds({ userDid: user.did, limit: 200 }))
  revalidatePath('/', 'layout')
}

export async function setTagsAction(form: FormData) {
  const user = await requireUser()
  await setSubscriptionTags(
    user.did,
    Number(form.get('subscriptionId')),
    normalizeTags(String(form.get('tags') ?? '').split(',')),
  )
  revalidatePath('/', 'layout')
}

export async function removePersonAction(form: FormData) {
  const user = await requireUser()
  await removeSubscription(user.did, Number(form.get('subscriptionId')))
  revalidatePath('/', 'layout')
}

export async function refreshAction() {
  const user = await requireUser()
  await refreshStaleFeeds({ userDid: user.did, limit: 200 })
  revalidatePath('/')
}

const LAYOUTS: Layout[] = ['timeline', 'grid', 'magazine']

export async function saveSettingsAction(form: FormData) {
  const user = await requireUser()
  const layout = String(form.get('layout'))
  const db = await getDb()
  await db
    .update(schema.users)
    .set({
      settings: {
        ...user.settings,
        layout: LAYOUTS.includes(layout as Layout) ? (layout as Layout) : 'timeline',
      },
    })
    .where(eq(schema.users.did, user.did))
  revalidatePath('/', 'layout')
  redirect('/settings?saved=1')
}

export async function saveAppearanceAction(form: FormData) {
  const user = await requireUser()
  const appearance = toAppearance({ scheme: form.get('scheme'), palette: form.get('palette') })
  const db = await getDb()
  await db
    .update(schema.users)
    .set({ settings: { ...user.settings, appearance } })
    .where(eq(schema.users.did, user.did))
  revalidatePath('/', 'layout')
  redirect('/settings?saved=appearance')
}

export async function addFilterAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser()
  const value = String(form.get('value') ?? '').trim()
  if (!value) return { error: 'Enter some text to match.' }
  if (value.length > 200) return { error: 'Keep it under 200 characters.' }

  const field = String(form.get('field')) as FilterField
  const op = String(form.get('op')) as FilterOp
  if (!(field in FILTER_FIELDS) || !(op in FILTER_OPS)) return { error: 'Invalid filter.' }

  // "scope" is "all", "tag:<name>" or "person:<id>".
  const scope = String(form.get('scope') ?? 'all')
  const scopeTag = scope.startsWith('tag:') ? scope.slice(4) : null
  const scopeSubscriptionId = scope.startsWith('person:') ? Number(scope.slice(7)) : null

  try {
    await createFilter(user.did, {
      field,
      op,
      value,
      caseSensitive: form.get('caseSensitive') === 'on',
      scopeTag,
      scopeSubscriptionId: Number.isInteger(scopeSubscriptionId) ? scopeSubscriptionId : null,
    })
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not save that filter.' }
  }
  revalidatePath('/', 'layout')
  return { ok: 'Filter added.' }
}

export async function toggleFilterAction(form: FormData) {
  const user = await requireUser()
  await setFilterEnabled(user.did, Number(form.get('id')), form.get('enabled') === 'true')
  revalidatePath('/', 'layout')
}

export async function deleteFilterAction(form: FormData) {
  const user = await requireUser()
  await deleteFilter(user.did, Number(form.get('id')))
  revalidatePath('/', 'layout')
}

/** Add a contact, or with an id change one. Private: this only touches our own database. */
export async function saveContactAction(id: number | null, form: FormData): Promise<ActionState> {
  const user = await requireUser()
  const field = (name: string) => String(form.get(name) ?? '')
  try {
    const contact = parseContact({
      name: field('name'),
      emails: field('emails'),
      links: field('links'),
      tags: field('tags'),
    })
    await saveContact(user.did, id, contact)
  } catch (err) {
    if (err instanceof ContactError) return { error: err.message }
    // Not the error itself, which could hold the contact's details.
    console.error('Could not save a contact')
    return { error: 'Couldn’t save that. Try again in a moment.' }
  }
  revalidatePath('/contacts')
  return { ok: id === null ? 'Contact added.' : 'Saved.' }
}

export async function deleteContactAction(id: number) {
  const user = await requireUser()
  await deleteContact(user.did, id)
  revalidatePath('/contacts')
}

const SIGNED_OUT = 'Your Bluesky sign-in has ended. Sign out and in again.'

/** What went wrong, for the person: only our own messages, not Bluesky's. */
function explain(err: unknown) {
  if (err instanceof PostError) return err.message
  console.error('Bluesky did not take that', err)
  return 'Bluesky didn’t take that. Try again in a moment.'
}

export type LikeResult = { likeUri: string | null } | { error: string }

/** Like a post, or take back the like given. */
export async function likeAction(uri: string, likeUri: string | null): Promise<LikeResult> {
  const user = await requireUser()
  if (!isPostUri(uri)) return { error: 'That isn’t a post.' }
  const agent = await getUserAgent(user.did)
  if (!agent) return { error: SIGNED_OUT }
  try {
    if (!likeUri) return { likeUri: await likePost(agent, uri) }
    await unlikePost(agent, user.did, likeUri)
    return { likeUri: null }
  } catch (err) {
    return { error: explain(err) }
  }
}

export async function replyAction(uri: string, text: string): Promise<ActionState> {
  const user = await requireUser()
  if (!isPostUri(uri)) return { error: 'That isn’t a post.' }
  const agent = await getUserAgent(user.did)
  if (!agent) return { error: SIGNED_OUT }
  try {
    await replyToPost(agent, uri, text)
  } catch (err) {
    return { error: explain(err) }
  }
  revalidatePath('/post/[did]/[rkey]', 'page')
  return { ok: 'Reply posted.' }
}
