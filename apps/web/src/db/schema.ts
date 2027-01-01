import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import type { Appearance } from '../lib/appearance'

export type Layout = 'timeline' | 'grid' | 'magazine'

export type UserSettings = {
  layout?: Layout
  appearance?: Appearance
}

export const users = pgTable('users', {
  did: text('did').primaryKey(),
  handle: text('handle'),
  displayName: text('display_name'),
  avatar: text('avatar'),
  settings: jsonb('settings').$type<UserSettings>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

// Key/value stores required by @atproto/oauth-client-node.
export const oauthStates = pgTable('oauth_states', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const oauthSessions = pgTable('oauth_sessions', {
  sub: text('sub').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Feeds are Bluesky accounts. Rows of kind 'rss' are left from before Urdr took those over. */
export type FeedKind = 'rss' | 'bsky_author'

// One row per upstream source, shared by every subscriber on the instance so
// each account is fetched once regardless of how many users added it.
export const feeds = pgTable('feeds', {
  id: serial('id').primaryKey(),
  kind: text('kind').$type<FeedKind>().notNull(),
  // The account DID; for 'rss', the feed URL.
  url: text('url').notNull().unique(),
  title: text('title'),
  siteUrl: text('site_url'),
  handle: text('handle'),
  avatar: text('avatar'),
  etag: text('etag'),
  lastModified: text('last_modified'),
  lastFetchedAt: timestamp('last_fetched_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userDid: text('user_did')
      .notNull()
      .references(() => users.did, { onDelete: 'cascade' }),
    feedId: integer('feed_id')
      .notNull()
      .references(() => feeds.id, { onDelete: 'cascade' }),
    customTitle: text('custom_title'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('subscriptions_user_feed').on(t.userDid, t.feedId)],
)

export const tags = pgTable(
  'tags',
  {
    id: serial('id').primaryKey(),
    userDid: text('user_did')
      .notNull()
      .references(() => users.did, { onDelete: 'cascade' }),
    name: text('name').notNull(),
  },
  (t) => [uniqueIndex('tags_user_name').on(t.userDid, t.name)],
)

export const subscriptionTags = pgTable(
  'subscription_tags',
  {
    subscriptionId: integer('subscription_id')
      .notNull()
      .references(() => subscriptions.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.subscriptionId, t.tagId] })],
)

// Someone's private address book. Only ever kept here: nothing writes it to their AT Protocol
// repo, which is public, and its tags are its own, so they don't show as tabs on the feed.
export const contacts = pgTable(
  'contacts',
  {
    id: serial('id').primaryKey(),
    userDid: text('user_did')
      .notNull()
      .references(() => users.did, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    emails: text('emails')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Web addresses of their profiles and sites.
    links: text('links')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('contacts_user').on(t.userDid)],
)

/** A picture in a post: a small copy, the full one, and its description. */
export type PostImage = { thumb: string; full: string; alt: string }

/** The page a post shares as a card. Its picture is the item's imageUrl. */
export type PostLink = { url: string; title: string; description: string }

export type ItemKind = 'article' | 'video' | 'post'

export const items = pgTable(
  'items',
  {
    id: serial('id').primaryKey(),
    feedId: integer('feed_id')
      .notNull()
      .references(() => feeds.id, { onDelete: 'cascade' }),
    guid: text('guid').notNull(),
    kind: text('kind').$type<ItemKind>().notNull().default('article'),
    title: text('title'),
    url: text('url'),
    author: text('author'),
    // Plain text only.
    summary: text('summary'),
    imageUrl: text('image_url'),
    // Every picture of a Bluesky post; imageUrl is the first.
    images: jsonb('images').$type<PostImage[]>().notNull().default([]),
    link: jsonb('link').$type<PostLink>(),
    // Hashtags.
    categories: text('categories')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('items_feed_guid').on(t.feedId, t.guid),
    index('items_feed_published').on(t.feedId, t.publishedAt),
  ],
)

export type FilterField = 'any' | 'summary' | 'author' | 'category'
export type FilterOp = 'contains' | 'not_contains'

// A condition every item in scope must satisfy. "not contains" hides matches
// (mute); "contains" keeps only matches. Scope narrows a filter to people with
// one tag or to one person; with neither it applies to everything.
export const contentFilters = pgTable(
  'content_filters',
  {
    id: serial('id').primaryKey(),
    userDid: text('user_did')
      .notNull()
      .references(() => users.did, { onDelete: 'cascade' }),
    field: text('field').$type<FilterField>().notNull().default('any'),
    op: text('op').$type<FilterOp>().notNull().default('not_contains'),
    value: text('value').notNull(),
    caseSensitive: boolean('case_sensitive').notNull().default(false),
    scopeTag: text('scope_tag'),
    scopeSubscriptionId: integer('scope_subscription_id').references(() => subscriptions.id, {
      onDelete: 'cascade',
    }),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('content_filters_user').on(t.userDid)],
)
