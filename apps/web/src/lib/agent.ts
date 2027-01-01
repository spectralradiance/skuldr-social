import { Agent } from '@atproto/api'
import { getOAuthClient } from './oauth'

/** Speaks to Bluesky as someone signed in here, or null if their sign-in there has ended. */
export async function getUserAgent(did: string): Promise<Agent | null> {
  try {
    const client = await getOAuthClient()
    return new Agent(await client.restore(did))
  } catch (err) {
    console.error('could not restore the Bluesky session', err)
    return null
  }
}
