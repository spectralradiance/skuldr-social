import { expect, test } from 'vitest'
import { waitForBrowser } from './callback.ts'

test('hands on what the browser brings back from signing in, and nothing else', async () => {
  const heard: string[] = []
  const address = await waitForBrowser((query) => heard.push(query))
  expect(address).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/)

  expect((await fetch(`${address}?code=a&state=b`)).status).toBe(200)
  expect((await fetch(address)).status).toBe(404)
  expect((await fetch(`${address}x?state=b`)).status).toBe(404)
  expect((await fetch(`${address}?state=b`, { method: 'POST' })).status).toBe(404)
  expect(heard).toEqual(['?code=a&state=b'])
})
