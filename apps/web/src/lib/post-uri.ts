const POST_URI = /^at:\/\/(did:(?:plc|web):[\w.:%-]+)\/app\.bsky\.feed\.post\/([\w.~:-]+)$/

export const isPostUri = (uri: string) => POST_URI.test(uri)

/** Where a post and its replies are shown here. */
export function postPath(uri: string) {
  const [, did, rkey] = POST_URI.exec(uri) ?? []
  return did ? `/post/${encodeURIComponent(did)}/${encodeURIComponent(rkey)}` : '/'
}

/** The post a path like that names, or null. */
export function postUriFrom(did: string, rkey: string) {
  try {
    const uri = `at://${decodeURIComponent(did)}/app.bsky.feed.post/${decodeURIComponent(rkey)}`
    return isPostUri(uri) ? uri : null
  } catch {
    return null
  }
}

/** The longest post Bluesky takes, in characters as people count them. */
export const MAX_POST_LENGTH = 300
