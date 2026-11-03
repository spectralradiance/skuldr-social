'use server'

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getDb, schema } from '@/db'
import type { Layout } from '@/db/schema'
import { parseOpml } from '@/lib/feeds/opml'
import {
  addSubscription,
  normalizeTags,
  refreshStaleFeeds,
  removeSubscription,
  setSubscriptionTags,
} from '@/lib/feeds/service'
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
    ? { ok: `Imported ${added} sources.`, error: `Couldn't add ${failed.length}: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}` }
    : { ok: `Imported ${added} sources.` }
}

export async function setTagsAction(form: FormData) {
  const user = await requireUser()
  await setSubscriptionTags(user.did, Number(form.get('subscriptionId')), splitTags(form.get('tags')))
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
  const muteWords = [
    ...new Set(
      String(form.get('muteWords') ?? '')
        .split('\n')
        .map((w) => w.trim())
        .filter(Boolean),
    ),
  ].slice(0, 200)
  const db = await getDb()
  await db
    .update(schema.users)
    .set({
      settings: { ...user.settings, layout: LAYOUTS.includes(layout as Layout) ? (layout as Layout) : 'timeline', muteWords },
    })
    .where(eq(schema.users.did, user.did))
  revalidatePath('/', 'layout')
  redirect('/settings?saved=1')
}
