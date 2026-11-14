type DidDocument = { service?: { id: string; type: string; serviceEndpoint: string }[] }

/** Find the PDS that hosts a DID's repo. */
export async function resolvePds(did: string): Promise<string | null> {
  let docUrl: string
  if (did.startsWith('did:plc:')) docUrl = `https://plc.directory/${did}`
  else if (did.startsWith('did:web:'))
    docUrl = `https://${decodeURIComponent(did.slice(8))}/.well-known/did.json`
  else return null

  const res = await fetch(docUrl, { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) return null
  const doc = (await res.json()) as DidDocument
  const pds = doc.service?.find((s) => s.id.endsWith('#atproto_pds'))?.serviceEndpoint
  return pds?.startsWith('https://') ? pds.replace(/\/$/, '') : null
}
