import type { Metadata } from 'next'
import Link from 'next/link'
import { Avatar } from '@/components/avatar'
import { Nav } from '@/components/nav'
import { toAppearance } from '@/lib/appearance'
import { desktop } from '@/lib/env'
import { currentUser } from '@/lib/session'
import './globals.css'

export const metadata: Metadata = {
  title: 'Skuldr',
  description: 'Your people, your data — on the AT Protocol.',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  const { scheme, palette } = toAppearance(user?.settings.appearance)
  return (
    <html
      lang="en"
      data-scheme={scheme}
      data-palette={palette}
      data-desktop={desktop ? '' : undefined}
    >
      <body>
        <div className={user ? 'shell' : 'shell signed-out'}>
          <header className="sidebar">
            <Link href="/" className="brand">
              Skuldr
            </Link>
            {user && (
              <>
                <Nav pages={desktop !== undefined} />
                <div className="who">
                  <Avatar
                    src={user.avatar}
                    name={user.displayName || user.handle || '?'}
                    size={36}
                  />
                  <div className="who-text">
                    {user.displayName && <strong>{user.displayName}</strong>}
                    <span className="small muted">@{user.handle ?? user.did}</span>
                  </div>
                  <form action="/logout" method="post">
                    <button className="link small">Sign out</button>
                  </form>
                </div>
              </>
            )}
          </header>
          <main>{children}</main>
        </div>
      </body>
    </html>
  )
}
