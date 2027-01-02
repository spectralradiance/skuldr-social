'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { pagesRoot, preview, publish, takeDown } from '@/lib/pages'
import { PageError, parsePage, readPage, removePage, writePage } from '@/lib/pages/store'
import { requireUser } from '@/lib/session'

export type PageResult = { ok?: string; error?: string; url?: string }

async function attempt(work: (root: string) => Promise<PageResult>): Promise<PageResult> {
  await requireUser()
  const root = pagesRoot()
  try {
    return await work(root)
  } catch (err) {
    if (err instanceof PageError) return { error: err.message }
    console.error('pages', err)
    return { error: 'That didn’t work. Try again in a moment.' }
  } finally {
    revalidatePath('/pages', 'layout')
  }
}

async function save(root: string, id: string, form: FormData) {
  const field = (name: string) => String(form.get(name) ?? '')
  const page = await readPage(root, id)
  if (!page) throw new PageError('That page isn’t here any more.')
  const fields = parsePage({
    title: field('title'),
    address: field('address'),
    summary: field('summary'),
    date: field('date'),
    site: field('site'),
  })
  await writePage(root, { ...page, ...fields })
}

export async function savePageAction(id: string, form: FormData) {
  return attempt(async (root) => {
    await save(root, id, form)
    return { ok: 'Saved.' }
  })
}

export async function previewPageAction(id: string, form: FormData) {
  return attempt(async (root) => {
    await save(root, id, form)
    return { ok: 'The preview is open in your browser.', url: await preview(root, id) }
  })
}

export async function publishPageAction(id: string, form: FormData) {
  return attempt(async (root) => {
    await save(root, id, form)
    return { ok: 'It’s online.', url: await publish(root, id) }
  })
}

export async function takeDownPageAction(id: string) {
  return attempt(async (root) => {
    await takeDown(root, id)
    return { ok: 'It’s off your site. You can publish it again any time.' }
  })
}

export async function removePageAction(id: string) {
  const result = await attempt(async (root) => {
    await removePage(root, id)
    return {}
  })
  if (!result.error) redirect('/pages')
  return result
}
