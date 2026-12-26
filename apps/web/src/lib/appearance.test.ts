import { describe, expect, it } from 'vitest'
import { toAppearance } from './appearance'

describe('toAppearance', () => {
  it('keeps known values', () => {
    expect(toAppearance({ scheme: 'black', palette: 'slate' })).toEqual({
      scheme: 'black',
      palette: 'slate',
    })
  })

  it('falls back on missing or unknown values', () => {
    const fallback = { scheme: 'system', palette: 'default' }
    expect(toAppearance()).toEqual(fallback)
    expect(toAppearance({ scheme: 'neon', palette: 'toString' })).toEqual(fallback)
  })
})
