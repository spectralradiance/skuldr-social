'use client'

import { useActionState } from 'react'
import { addFilterAction } from '../actions'

type Option = { value: string; label: string }

export function AddFilterForm({
  fields,
  ops,
  scopes,
}: {
  fields: Option[]
  ops: Option[]
  scopes: { label: string; options: Option[] }[]
}) {
  const [state, action, pending] = useActionState(addFilterAction, {})
  return (
    <form action={action} className="stack">
      <div className="filter-builder">
        <div>
          <label htmlFor="f-field">Where</label>
          <select id="f-field" name="field" defaultValue="any">
            {fields.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-op">Rule</label>
          <select id="f-op" name="op" defaultValue="not_contains">
            {ops.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="grow">
          <label htmlFor="f-value">Text</label>
          <input
            id="f-value"
            name="value"
            type="text"
            placeholder="e.g. sponsored"
            required
            maxLength={200}
          />
        </div>
        <div>
          <label htmlFor="f-scope">Applies to</label>
          <select id="f-scope" name="scope" defaultValue="all">
            <option value="all">All sources</option>
            {scopes.map(
              (g) =>
                g.options.length > 0 && (
                  <optgroup key={g.label} label={g.label}>
                    {g.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ),
            )}
          </select>
        </div>
      </div>
      <div className="row" style={{ alignItems: 'center' }}>
        <label className="checkbox">
          <input type="checkbox" name="caseSensitive" /> Match case
        </label>
        <span className="grow" />
        <button className="primary" type="submit" disabled={pending}>
          {pending ? 'Adding…' : 'Add filter'}
        </button>
      </div>
      {state.ok && <p className="ok small">{state.ok}</p>}
      {state.error && <p className="error small">{state.error}</p>}
    </form>
  )
}
