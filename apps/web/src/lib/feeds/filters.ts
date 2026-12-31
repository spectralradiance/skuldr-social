import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm'
import { getDb, schema } from '@/db'
import type { FilterField, FilterOp } from '@/db/schema'

const { contentFilters, items, subscriptions, subscriptionTags, tags } = schema

export type ContentFilter = typeof contentFilters.$inferSelect

export const FILTER_FIELDS: Record<FilterField, string> = {
  any: 'Anywhere',
  summary: 'Text',
  author: 'Author',
  category: 'Hashtag',
}

export const FILTER_OPS: Record<FilterOp, string> = {
  contains: 'contains',
  not_contains: 'does not contain',
}

// Categories are joined with newlines so a substring match never spans two of them.
function fieldExpr(field: FilterField): SQL {
  const cats = sql`array_to_string(${items.categories}, E'\n')`
  switch (field) {
    case 'summary':
      return sql`coalesce(${items.summary}, '')`
    case 'author':
      return sql`coalesce(${items.author}, '')`
    case 'category':
      return cats
    case 'any':
      return sql`concat_ws(E'\n', ${items.summary}, ${items.author}, ${cats})`
  }
}

/** SQL condition an item must meet for this filter (true for items outside its scope). */
export function filterCondition(f: ContentFilter): SQL {
  const expr = fieldExpr(f.field)
  const match = f.caseSensitive
    ? sql`strpos(${expr}, ${f.value}) > 0`
    : sql`strpos(lower(${expr}), lower(${f.value})) > 0`
  const cond = f.op === 'contains' ? match : sql`not (${match})`

  if (f.scopeSubscriptionId != null)
    return sql`(${subscriptions.id} <> ${f.scopeSubscriptionId} or ${cond})`
  if (f.scopeTag != null) {
    return sql`(not exists (
      select 1 from ${subscriptionTags} st join ${tags} t on t.id = st.tag_id
      where st.subscription_id = ${subscriptions.id} and t.name = ${f.scopeTag}) or ${cond})`
  }
  return cond
}

export async function listFilters(userDid: string, { enabledOnly = false } = {}) {
  const db = await getDb()
  const where = and(
    eq(contentFilters.userDid, userDid),
    // Filters on the title were for RSS articles; posts have none.
    inArray(contentFilters.field, Object.keys(FILTER_FIELDS) as FilterField[]),
    enabledOnly ? eq(contentFilters.enabled, true) : undefined,
  )
  return db
    .select()
    .from(contentFilters)
    .where(where)
    .orderBy(asc(contentFilters.createdAt), asc(contentFilters.id))
}

export type NewFilter = {
  field: FilterField
  op: FilterOp
  value: string
  caseSensitive: boolean
  scopeTag: string | null
  scopeSubscriptionId: number | null
}

export async function createFilter(userDid: string, f: NewFilter) {
  const db = await getDb()
  if (f.scopeSubscriptionId != null) {
    const [sub] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(and(eq(subscriptions.id, f.scopeSubscriptionId), eq(subscriptions.userDid, userDid)))
    if (!sub) throw new Error('Unknown person')
  }
  await db.insert(contentFilters).values({ ...f, userDid })
}

export async function setFilterEnabled(userDid: string, id: number, enabled: boolean) {
  const db = await getDb()
  await db
    .update(contentFilters)
    .set({ enabled })
    .where(and(eq(contentFilters.id, id), eq(contentFilters.userDid, userDid)))
}

export async function deleteFilter(userDid: string, id: number) {
  const db = await getDb()
  await db
    .delete(contentFilters)
    .where(and(eq(contentFilters.id, id), eq(contentFilters.userDid, userDid)))
}
