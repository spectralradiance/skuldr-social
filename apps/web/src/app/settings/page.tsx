import { PALETTES, SCHEMES, toAppearance } from '@/lib/appearance'
import { desktop } from '@/lib/env'
import { requireUser } from '@/lib/session'
import { saveAppearanceAction, saveSettingsAction } from '../actions'

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>
}) {
  const user = await requireUser()
  const { saved } = await searchParams
  const settings = user.settings
  const appearance = toAppearance(settings.appearance)

  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Settings</h1>

      <form action={saveAppearanceAction} className="card stack">
        <h2 style={{ margin: 0, fontSize: 18 }}>Appearance</h2>
        <div>
          <label htmlFor="scheme">Theme</label>
          <select id="scheme" name="scheme" defaultValue={appearance.scheme}>
            {Object.entries(SCHEMES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="palettes">
          <legend>Palette</legend>
          {Object.entries(PALETTES).map(([id, p]) => (
            <label key={id} className="palette">
              <span className="swatch" aria-hidden>
                {[p.light, p.dark].map(([bg, text, accent]) => (
                  <span key={bg} style={{ background: bg, color: text }}>
                    a <i style={{ background: accent }} />
                  </span>
                ))}
              </span>
              <input
                type="radio"
                name="palette"
                value={id}
                defaultChecked={appearance.palette === id}
              />{' '}
              {p.label}
            </label>
          ))}
        </fieldset>
        <div className="row">
          <button className="primary" type="submit">
            Save
          </button>
          {saved === 'appearance' && <span className="ok small">Saved.</span>}
        </div>
      </form>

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
        <p className="small muted" style={{ margin: 0 }}>
          To hide or keep posts by words, author or hashtag, use <a href="/filters">Filters</a>.
        </p>
        <div className="row">
          <button className="primary" type="submit">
            Save
          </button>
          {saved === '1' && <span className="ok small">Saved.</span>}
        </div>
      </form>

      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: 18 }}>Your data</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Your posts and profile live in your own AT Protocol repository. The people in your feed,
          contacts, tags and settings are stored {desktop ? 'only on this computer' : 'here'};
          export them any time.
        </p>
        <div className="row">
          <a className="button" href="/export/repo">
            Download repository (.car)
          </a>
          <a className="button" href="/export">
            Download {desktop ? 'what’s on this computer' : 'instance data'} (.json)
          </a>
        </div>
      </section>
    </div>
  )
}
