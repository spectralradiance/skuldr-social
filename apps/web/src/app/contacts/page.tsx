import type { Metadata } from 'next'
import { listContacts } from '@/lib/contacts'
import { requireUser } from '@/lib/session'
import { ContactBook } from './book'

export const metadata: Metadata = { title: 'Contacts · Skuldr' }

export default async function ContactsPage() {
  const user = await requireUser()
  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Contacts</h1>
      <p className="muted">
        Your private address book. It’s never posted or shown on your site, it isn’t part of your
        Bluesky account, and nobody is told they’re in it. It’s kept on this Skuldr server, so
        whoever runs the server could read it.
      </p>
      <ContactBook contacts={await listContacts(user.did)} />
    </div>
  )
}
