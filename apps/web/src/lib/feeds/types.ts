import type { ItemKind, PostImage, PostLink } from '@/db/schema'

export type FetchedItem = {
  guid: string
  kind: ItemKind
  title: string | null
  url: string | null
  author: string | null
  summary: string | null
  imageUrl: string | null
  images: PostImage[]
  link: PostLink | null
  categories: string[]
  publishedAt: Date
}

export type FetchedFeed = {
  title: string | null
  siteUrl: string | null
  handle: string | null
  avatar: string | null
  items: FetchedItem[]
}
