import { JoseKey } from '@atproto/oauth-client-node'

// Prints a value for OAUTH_PRIVATE_KEYS: one ES256 key for the confidential
// OAuth client. Add a second key before removing the first to rotate.
const key = await JoseKey.generate(['ES256'], `key-${Date.now()}`)
console.log(JSON.stringify([key.privateJwk]))
