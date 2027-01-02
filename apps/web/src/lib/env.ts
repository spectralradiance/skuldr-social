import path from 'node:path'

const isProd = process.env.NODE_ENV === 'production'

const DEV_SESSION_SECRET = 'dev-only-session-secret-change-me-0123456789'

export const env = {
  isProd,
  // Unset in dev: the app runs on the AT Protocol loopback client.
  publicUrl: process.env.PUBLIC_URL?.replace(/\/$/, ''),
  devOrigin: 'http://127.0.0.1:3000',
  get sessionSecret(): string {
    const secret = process.env.SESSION_SECRET
    if (secret && secret.length >= 32) return secret
    if (isProd) throw new Error('SESSION_SECRET (32+ chars) is required in production')
    return DEV_SESSION_SECRET
  },
  allowDevLogin: !isProd && process.env.ALLOW_DEV_LOGIN === '1',
  feedRefreshMinutes: Number(process.env.FEED_REFRESH_MINUTES ?? 15),
}

/**
 * Set by the desktop app (desktop/main.ts), which runs this server for its own window only.
 * `callback` is where it waits for the browser to come back from signing in.
 */
export const desktop =
  process.env.SKULDR_KEY && process.env.SKULDR_ORIGIN && process.env.SKULDR_CALLBACK
    ? {
        key: process.env.SKULDR_KEY,
        origin: process.env.SKULDR_ORIGIN,
        callback: process.env.SKULDR_CALLBACK,
        /** Skuldr's own folder in Documents. The database is in it, and so are the pages. */
        folder: path.dirname(process.env.PGLITE_DIR ?? path.resolve('.data', 'pglite')),
        /** The address of site/oauth/desktop-client.json, once that's online. */
        clientId: process.env.SKULDR_CLIENT_ID,
      }
    : undefined

export function origin(): string {
  return desktop?.origin ?? env.publicUrl ?? env.devOrigin
}
