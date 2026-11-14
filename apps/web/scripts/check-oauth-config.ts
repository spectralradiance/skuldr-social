import { JoseKey, NodeOAuthClient, requestLocalLock } from '@atproto/oauth-client-node'

// Builds the production (confidential) OAuth client with throwaway keys and
// in-memory stores, to catch metadata mistakes without a real deployment.
const base = 'https://social.example.com'
const key = await JoseKey.generate(['ES256'], 'k1')
const mem = () => {
  const m = new Map<string, any>()
  return {
    set: async (k: string, v: any) => void m.set(k, v),
    get: async (k: string) => m.get(k),
    del: async (k: string) => void m.delete(k),
  }
}
const client = new NodeOAuthClient({
  clientMetadata: {
    client_id: `${base}/oauth/client-metadata.json`,
    client_name: 'Skuldr',
    client_uri: base,
    redirect_uris: [`${base}/oauth/callback`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    scope: 'atproto transition:generic',
    application_type: 'web',
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    dpop_bound_access_tokens: true,
    jwks_uri: `${base}/oauth/jwks.json`,
  },
  keyset: [key],
  stateStore: mem(),
  requestLock: requestLocalLock,
  sessionStore: mem(),
})
const served = JSON.parse(JSON.stringify(client.jwks))
if (served.keys.some((k: Record<string, unknown>) => 'd' in k))
  throw new Error('private key material in public JWKS')
console.log(
  'ok:',
  client.clientMetadata.client_id,
  '-',
  served.keys.length,
  'public key(s), no private fields',
)
