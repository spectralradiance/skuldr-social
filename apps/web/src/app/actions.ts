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
import { parseOpml } from '@/lib/feeds/opml'
import {
  addSubscription,
  normalizeTags,
  refreshStaleFeeds,
  removeSubscription,
  setSubscriptionTags,
} from '@/lib/feeds/service'
import { toAppearance } from '@/lib/appearance'
import { addPeople } from '@/lib/people'
import { requireUser } from '@/lib/session'

export type ActionState = { ok?: string; error?: string }

const splitTags = (raw: FormDataEntryValue | null) => normalizeTags(String(raw ?? '').split(','))

export async function addSourceAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser()
  const input = String(form.get('source') ?? '').trim()
  if (!input) return { error: 'Paste a URL or a Bluesky handle.' }
  try {
    await addSubscription(user.did, input, splitTags(form.get('tags')))
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not add that source.' }
  }
  revalidatePath('/', 'layout')
  return { ok: 'Source added.' }
}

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

export async function importOpmlAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser()
  const file = form.get('opml')
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose an OPML file.' }
  if (file.size > 2 * 1024 * 1024) return { error: 'That file is larger than 2 MB.' }

  let entries
  try {
    entries = parseOpml(await file.text())
  } catch {
    return { error: 'That file is not valid OPML.' }
  }
  if (entries.length === 0) return { error: 'No feeds found in that file.' }

  const failed: string[] = []
  for (const e of entries.slice(0, 500)) {
    try {
      await addSubscription(user.did, e.xmlUrl, e.tags, { isFeedUrl: true })
    } catch {
      failed.push(e.title ?? e.xmlUrl)
    }
  }
  revalidatePath('/', 'layout')
  const added = Math.min(entries.length, 500) - failed.length
  return failed.length
    ? {
        ok: `Imported ${added} sources.`,
        error: `Couldn't add ${failed.length}: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}`,
      }
    : { ok: `Imported ${added} sources.` }
}

export async function setTagsAction(form: FormData) {
  const user = await requireUser()
  await setSubscriptionTags(
    user.did,
    Number(form.get('subscriptionId')),
    splitTags(form.get('tags')),
  )
  revalidatePath('/', 'layout')
}

export async function removeSourceAction(form: FormData) {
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

  // "scope" is "all", "tag:<name>" or "source:<id>".
  const scope = String(form.get('scope') ?? 'all')
  const scopeTag = scope.startsWith('tag:') ? scope.slice(4) : null
  const scopeSubscriptionId = scope.startsWith('source:') ? Number(scope.slice(7)) : null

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
