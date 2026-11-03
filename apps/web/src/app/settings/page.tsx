import { requireUser } from '@/lib/session'
import { saveSettingsAction } from '../actions'

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const user = await requireUser()
  const { saved } = await searchParams
  const settings = user.settings

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Settings</h1>

      <form action={saveSettingsAction} className="card stack">
        <h2 style={{ margin: 0, fontSize: 18 }}>Feed</h2>
        <div>
          <label htmlFor="layout">Default layout</label>
          <select id="layout" name="layout" defaultValue={settings.layout ?? 'timeline'}>
            <option value="timeline">Timeline</option>
            <option value="grid">Grid</option>
            <option value="magazine">Magazine</option>
          </select>
        </div>
        <div>
          <label htmlFor="muteWords">Muted words and phrases, one per line — hidden across every source</label>
          <textarea id="muteWords" name="muteWords" rows={6} defaultValue={(settings.muteWords ?? []).join('\n')} />
        </div>
        <div className="row">
          <button className="primary" type="submit">
            Save
          </button>
          {saved && <span className="ok small">Saved.</span>}
        </div>
      </form>

      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: 18 }}>Your data</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Your posts and profile live in your own AT Protocol repository, not on this instance. Feed sources, tags and
          settings are stored here; export them any time.
        </p>
        <div className="row">
          <a className="button" href="/export/repo">
            Download repository (.car)
          </a>
          <a className="button" href="/export">
            Download instance data (.json)
          </a>
          <a className="button" href="/opml">
            Subscriptions (.opml)
          </a>
        </div>
      </section>
    </div>
  )
}
