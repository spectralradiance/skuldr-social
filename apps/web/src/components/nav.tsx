'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './icons'

const PAGES = [
  { href: '/', label: 'Feed', icon: 'home' },
  { href: '/people', label: 'People', icon: 'people' },
  { href: '/pages', label: 'Pages', icon: 'pages' },
  { href: '/contacts', label: 'Contacts', icon: 'contacts' },
  { href: '/filters', label: 'Filters', icon: 'filter' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const

/** Pages are the desktop app's: they're published from files on the computer. */
export function Nav({ pages }: { pages: boolean }) {
  const path = usePathname()
  return (
    <nav className="nav" aria-label="Main">
      {PAGES.filter((p) => pages || p.href !== '/pages').map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={
            path === p.href || (p.href !== '/' && path.startsWith(`${p.href}/`))
              ? 'page'
              : undefined
          }
        >
          <Icon name={p.icon} size={22} />
          {p.label}
        </Link>
      ))}
    </nav>
  )
}
