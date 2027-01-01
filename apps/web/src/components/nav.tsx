'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './icons'

const PAGES = [
  { href: '/', label: 'Feed', icon: 'home' },
  { href: '/people', label: 'People', icon: 'people' },
  { href: '/contacts', label: 'Contacts', icon: 'contacts' },
  { href: '/filters', label: 'Filters', icon: 'filter' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const

export function Nav() {
  const path = usePathname()
  return (
    <nav className="nav" aria-label="Main">
      {PAGES.map((p) => (
        <Link key={p.href} href={p.href} aria-current={path === p.href ? 'page' : undefined}>
          <Icon name={p.icon} size={22} />
          {p.label}
        </Link>
      ))}
    </nav>
  )
}
