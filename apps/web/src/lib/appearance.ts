// The app's own look, chosen in Settings. The colours are in globals.css; public sites will use
// their owner's app.skuldr.theme record instead.

export const SCHEMES = {
  system: 'Same as the system',
  light: 'Light',
  dark: 'Dark',
  black: 'Black',
} as const

export type Scheme = keyof typeof SCHEMES

/** Background, text and accent of each palette, for the swatches in Settings. */
export const PALETTES = {
  default: {
    label: 'Skuldr',
    light: ['#fbfaf7', '#1d1c1a', '#2f5bd3'],
    dark: ['#141412', '#ecebe6', '#7d9cff'],
  },
  parchment: {
    label: 'Parchment',
    light: ['#f5eedc', '#3b3226', '#2f5bd3'],
    dark: ['#1e1a15', '#e8dfcc', '#7d9cff'],
  },
  slate: {
    label: 'Slate',
    light: ['#eceff4', '#2e3440', '#2f5bd3'],
    dark: ['#242933', '#e5e9f0', '#7d9cff'],
  },
  mono: {
    label: 'Mono',
    light: ['#ffffff', '#111111', '#111111'],
    dark: ['#121212', '#eeeeee', '#eeeeee'],
  },
  ink: {
    label: 'Ink',
    light: ['#ffffff', '#000000', '#0000c8'],
    dark: ['#000000', '#ffffff', '#ffd400'],
  },
  blazon: {
    label: 'Blazon',
    light: ['#ffffff', '#14306e', '#1f4fbf'],
    dark: ['#000000', '#e6be5a', '#ffd97a'],
  },
} as const

export type Palette = keyof typeof PALETTES

export type Appearance = { scheme: Scheme; palette: Palette }

/** Settings as stored or sent by a form, with anything unknown replaced by the default. */
export function toAppearance(raw: { scheme?: unknown; palette?: unknown } = {}): Appearance {
  const { scheme, palette } = raw
  return {
    scheme:
      typeof scheme === 'string' && Object.hasOwn(SCHEMES, scheme) ? (scheme as Scheme) : 'system',
    palette:
      typeof palette === 'string' && Object.hasOwn(PALETTES, palette)
        ? (palette as Palette)
        : 'default',
  }
}
