import type { Metadata } from 'next'
import Link from 'next/link'
import { toAppearance } from '@/lib/appearance'
import { currentUser } from '@/lib/session'
import './globals.css'

export const metadata: Metadata = {
  title: 'Skuldr',
  description: 'Your feeds, your data — on the AT Protocol.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const { scheme, palette } = toAppearance(user?.settings.appearance)
  return (
    <html lang="en" data-scheme={scheme} data-palette={palette}>
      <body>
        <header className="topbar">
          <div className="container">
            <Link href="/" className="brand">
              Skuldr
            </Link>
            <nav className="nav">
              {user && (
                <>
                  <Link href="/">Feed</Link>
                  <Link href="/people">People</Link>
                  <Link href="/sources">Sources</Link>
                  <Link href="/filters">Filters</Link>
                  <Link href="/settings">Settings</Link>
                </>
              )}
            </nav>
            {user && (
              <div className="who">
                {user.avatar && <img className="avatar" src={user.avatar} alt="" />}
                <span className="handle">@{user.handle ?? user.did}</span>
                <form action="/logout" method="post">
                  <button className="link">Sign out</button>
                </form>
              </div>
            )}
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  )
}
