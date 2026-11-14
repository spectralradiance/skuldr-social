import { XMLParser } from 'fast-xml-parser'

export type OpmlEntry = {
  title: string | null
  xmlUrl: string
  htmlUrl: string | null
  tags: string[]
}

type Outline = {
  '@_text'?: string
  '@_title'?: string
  '@_xmlUrl'?: string
  '@_htmlUrl'?: string
  '@_category'?: string
  outline?: Outline | Outline[]
}

const asArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]

/** Parse OPML. Nested folders become tags, as do comma-separated `category` attributes. */
export function parseOpml(xml: string): OpmlEntry[] {
  const doc = new XMLParser({ ignoreAttributes: false, processEntities: true }).parse(xml)
  const out: OpmlEntry[] = []
  const walk = (nodes: Outline[], folders: string[]) => {
    for (const node of nodes) {
      const label = node['@_title'] ?? node['@_text'] ?? null
      if (node['@_xmlUrl']) {
        const categories = (node['@_category'] ?? '')
          .split(',')
          .map((c) => c.trim().replace(/^\//, ''))
          .filter(Boolean)
        out.push({
          title: label,
          xmlUrl: node['@_xmlUrl'],
          htmlUrl: node['@_htmlUrl'] ?? null,
          tags: [...folders, ...categories],
        })
      }
      walk(asArray(node.outline), label && !node['@_xmlUrl'] ? [...folders, label] : folders)
    }
  }
  walk(asArray(doc?.opml?.body?.outline), [])
  return out
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Flat OPML with tags in the `category` attribute, which most readers understand. */
export function buildOpml(title: string, entries: OpmlEntry[]): string {
  const lines = entries.map((e) => {
    const attrs = [
      `type="rss"`,
      `text="${esc(e.title ?? e.xmlUrl)}"`,
      `title="${esc(e.title ?? e.xmlUrl)}"`,
      `xmlUrl="${esc(e.xmlUrl)}"`,
      e.htmlUrl ? `htmlUrl="${esc(e.htmlUrl)}"` : '',
      e.tags.length ? `category="${esc(e.tags.join(','))}"` : '',
    ].filter(Boolean)
    return `    <outline ${attrs.join(' ')}/>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>${esc(title)}</title>
    <dateCreated>${new Date().toUTCString()}</dateCreated>
  </head>
  <body>
${lines.join('\n')}
  </body>
</opml>
`
}
