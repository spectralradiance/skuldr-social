import {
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

export type Layout = 'timeline' | 'grid' | 'magazine'

export type UserSettings = {
  layout?: Layout
  muteWords?: string[]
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

export type FeedKind = 'rss' | 'bsky_author'

// One row per upstream source, shared by every subscriber on the instance so
// each feed is fetched once regardless of how many users follow it.
export const feeds = pgTable('feeds', {
  id: serial('id').primaryKey(),
  kind: text('kind').$type<FeedKind>().notNull(),
  // RSS: the feed URL. bsky_author: the account DID.
  url: text('url').notNull().unique(),
  title: text('title'),
  siteUrl: text('site_url'),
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
    // Plain text only. Full-text HTML needs a sanitizer before it can be shown.
    summary: text('summary'),
    imageUrl: text('image_url'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('items_feed_guid').on(t.feedId, t.guid),
    index('items_feed_published').on(t.feedId, t.publishedAt),
  ],
)
