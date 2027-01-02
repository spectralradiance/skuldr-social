import {
  JoseKey,
  NodeOAuthClient,
  requestLocalLock,
  buildAtprotoLoopbackClientMetadata,
  type NodeSavedSession,
  type NodeSavedState,
  type OAuthClientMetadataInput,
} from '@atproto/oauth-client-node'
import { eq, lt } from 'drizzle-orm'
import { desktop, env, origin } from './env'
import { getDb, schema } from '@/db'

export const OAUTH_SCOPE = 'atproto transition:generic'
const STATE_TTL_MS = 60 * 60 * 1000

function callbackUrl() {
  return desktop?.callback ?? `${origin()}/oauth/callback`
}

async function createClient(): Promise<NodeOAuthClient> {
  const db = await getDb()

  const stateStore = {
    async set(key: string, value: NodeSavedState) {
      await db
        .delete(schema.oauthStates)
        .where(lt(schema.oauthStates.createdAt, new Date(Date.now() - STATE_TTL_MS)))
      await db.insert(schema.oauthStates).values({ key, value }).onConflictDoUpdate({
        target: schema.oauthStates.key,
        set: { value },
      })
    },
    async get(key: string) {
      const [row] = await db
        .select()
        .from(schema.oauthStates)
        .where(eq(schema.oauthStates.key, key))
      return row?.value as NodeSavedState | undefined
    },
    async del(key: string) {
      await db.delete(schema.oauthStates).where(eq(schema.oauthStates.key, key))
    },
  }

  const sessionStore = {
    async set(sub: string, value: NodeSavedSession) {
      await db
        .insert(schema.oauthSessions)
        .values({ sub, value })
        .onConflictDoUpdate({
          target: schema.oauthSessions.sub,
          set: { value, updatedAt: new Date() },
        })
    },
    async get(sub: string) {
      const [row] = await db
        .select()
        .from(schema.oauthSessions)
        .where(eq(schema.oauthSessions.sub, sub))
      return row?.value as NodeSavedSession | undefined
    },
    async del(sub: string) {
      await db.delete(schema.oauthSessions).where(eq(schema.oauthSessions.sub, sub))
    },
  }

  if (desktop?.clientId) {
    // An installed app can't keep a secret, so it has no keys. What's here has to match the file.
    return new NodeOAuthClient({
      clientMetadata: {
        client_id: desktop.clientId,
        client_name: 'Skuldr',
        client_uri: new URL(desktop.clientId).origin,
        redirect_uris: [callbackUrl()],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: OAUTH_SCOPE,
        application_type: 'native',
        token_endpoint_auth_method: 'none',
        dpop_bound_access_tokens: true,
      } as OAuthClientMetadataInput,
      stateStore,
      sessionStore,
      requestLock: requestLocalLock,
    })
  }

  if (desktop || !env.publicUrl) {
    // The desktop app and local development: loopback client, no keys or public metadata needed.
    return new NodeOAuthClient({
      clientMetadata: buildAtprotoLoopbackClientMetadata({
        scope: OAUTH_SCOPE,
        redirect_uris: [callbackUrl()],
      }),
      stateStore,
      sessionStore,
      requestLock: requestLocalLock,
    })
  }

  const rawKeys = process.env.OAUTH_PRIVATE_KEYS
  if (!rawKeys) throw new Error('OAUTH_PRIVATE_KEYS is required when PUBLIC_URL is set')
  const jwks = JSON.parse(rawKeys) as Array<Record<string, unknown>>
  const keyset = await Promise.all(
    jwks.map((jwk, i) => JoseKey.fromImportable(jwk as never, String(jwk.kid ?? `key${i}`))),
  )

  const clientMetadata: OAuthClientMetadataInput = {
    client_id: `${env.publicUrl}/oauth/client-metadata.json`,
    client_name: 'Skuldr',
    client_uri: env.publicUrl,
    redirect_uris: [callbackUrl()],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    scope: OAUTH_SCOPE,
    application_type: 'web',
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'ES256',
    dpop_bound_access_tokens: true,
    jwks_uri: `${env.publicUrl}/oauth/jwks.json`,
  }

  // In-process lock: fine while one web process handles OAuth refreshes.
  return new NodeOAuthClient({
    clientMetadata,
    keyset,
    stateStore,
    sessionStore,
    requestLock: requestLocalLock,
  })
}

const g = globalThis as unknown as { skuldrOauth?: Promise<NodeOAuthClient> }

export function getOAuthClient(): Promise<NodeOAuthClient> {
  g.skuldrOauth ??= createClient().catch((err) => {
    g.skuldrOauth = undefined
    throw err
  })
  return g.skuldrOauth
}
