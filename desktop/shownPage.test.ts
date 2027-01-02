import { expect, it } from 'vitest'
import { shownPage } from './shownPage.ts'

it('opens only Skuldr’s own pages', () => {
  const shown = (page: string) => shownPage(['Skuldr.exe', `--show=${page}`])
  expect(shown('people')).toBe('/people')
  expect(shown('pages')).toBe('/pages')
  expect(shown('pages/a1-b2')).toBe('/pages/a1-b2')
  expect(shown('post/did%3Aplc%3Aabc/3kx')).toBe('/post/did%3Aplc%3Aabc/3kx')
  for (const no of [
    '',
    'logout',
    'contacts',
    'export',
    '//example.com',
    'post/x',
    'pages/',
    'pages/a/b',
    'pages/../logout',
    'post/did:plc:a/../../logout',
  ])
    expect(shown(no)).toBeUndefined()
  expect(shownPage(['Skuldr.exe'])).toBeUndefined()
})
