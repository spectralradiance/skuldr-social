import type { PostImage, PostLink } from '@/db/schema'

type ImageView = { thumb: string; fullsize?: string; alt?: string }
type MediaView = {
  images?: ImageView[]
  thumbnail?: string
  external?: { uri?: string; thumb?: string; title?: string; description?: string }
}
/** The parts of a post's embed used here. A quote with pictures of its own keeps them in `media`. */
export type EmbedView = MediaView & { media?: MediaView }

/** Bluesky's labels for pictures people are warned about before seeing. */
const SENSITIVE = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore'])

export type Label = { val: string; neg?: boolean }

/** Whether Bluesky says not to show something, even in a conversation. */
export const isHidden = (labels: Label[] = []) =>
  labels.some((l) => !l.neg && ['spam', 'impersonation', '!hide'].includes(l.val))

export const isSensitive = (labels: Label[] = []) =>
  labels.some((l) => !l.neg && SENSITIVE.has(l.val))

/** Accounts not to put forward unasked: sensitive ones, and what Bluesky marks as spam or worse. */
export const isUnsuggestable = (labels: Label[] = []) =>
  isSensitive(labels) ||
  labels.some((l) => !l.neg && ['spam', 'impersonation', '!hide', '!warn'].includes(l.val))

/**
 * A post's pictures, and the still of its video or link card. Labelled posts give none: the post
 * links to Bluesky, which asks first.
 */
export function readEmbed(
  embed: EmbedView | undefined,
  labels: Label[] = [],
): { images: PostImage[]; imageUrl: string | null; link: PostLink | null } {
  const media = embed?.media ?? embed
  const card = media?.external
  const link =
    card?.uri && /^https?:/i.test(card.uri)
      ? { url: card.uri, title: card.title || card.uri, description: card.description ?? '' }
      : null
  if (isSensitive(labels)) {
    return { images: [], imageUrl: null, link }
  }
  const images = (media?.images ?? []).map((i) => ({
    thumb: i.thumb,
    full: i.fullsize ?? i.thumb,
    alt: i.alt ?? '',
  }))
  return {
    images,
    imageUrl: images[0]?.thumb ?? media?.thumbnail ?? media?.external?.thumb ?? null,
    link,
  }
}
