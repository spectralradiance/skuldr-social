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

export function origin(): string {
  return env.publicUrl ?? env.devOrigin
}
