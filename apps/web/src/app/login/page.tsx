import { redirect } from 'next/navigation'
import { desktop, env } from '@/lib/env'
import { currentUser } from '@/lib/session'

const ERRORS: Record<string, string> = {
  missing: 'Enter your handle.',
  resolve: "Couldn't find that account. Check the handle and try again.",
  callback: 'Sign-in was cancelled or failed. Please try again.',
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; waiting?: string }>
}) {
  if (await currentUser()) redirect('/')
  const { error, waiting } = await searchParams

  return (
    <div className="login card stack">
      <div>
        <h1 style={{ margin: 0 }}>Sign in</h1>
        <p className="muted">
          Use your Bluesky or other AT Protocol account. You'll approve access on your account's own
          server{desktop && ', in your browser'}. Skuldr never sees your password.
        </p>
      </div>
      <form action="/oauth/login" method="post" className="stack">
        <div>
          <label htmlFor="handle">Handle</label>
          <input
            id="handle"
            name="handle"
            type="text"
            placeholder="you.bsky.social"
            autoComplete="username"
            required
          />
        </div>
        {waiting !== undefined && (
          <p role="status">Approve it in your browser, and you'll be signed in here.</p>
        )}
        {error && <p className="error">{ERRORS[error] ?? 'Something went wrong.'}</p>}
        <button className="primary" type="submit">
          Continue
        </button>
      </form>
      {env.allowDevLogin && (
        <form action="/dev-login" method="post">
          <p className="muted small">Development mode only:</p>
          <button type="submit">Continue as local test user</button>
        </form>
      )}
    </div>
  )
}
