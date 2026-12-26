import type { ItemKind, PostImage } from '@/db/schema'

export type FetchedItem = {
  guid: string
  kind: ItemKind
  title: string | null
  url: string | null
  author: string | null
  summary: string | null
  imageUrl: string | null
  images: PostImage[]
  categories: string[]
  publishedAt: Date
}

export type FetchedFeed = {
  title: string | null
  siteUrl: string | null
  items: FetchedItem[]
  etag?: string | null
  lastModified?: string | null
}
