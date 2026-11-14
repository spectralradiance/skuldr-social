const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
}

// Reduce feed HTML to plain text. Output is rendered as text by React, so
// nothing here needs to be safe as HTML.
export function toPlainText(html: string | undefined | null, max = 400): string | null {
  if (!html) return null
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code =
          e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(code) ? String.fromCodePoint(code) : m
      }
      return ENTITIES[e.toLowerCase()] ?? m
    })
    .replace(/\s+/g, ' ')
    .trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export function firstImage(html: string | undefined | null): string | null {
  const m = html?.match(/<img[^>]+src=["']([^"']+)["']/i)
  return m && /^https?:\/\//.test(m[1]) ? m[1] : null
}

// Only http(s) links ever reach an href, so feeds can't inject javascript: URLs.
export function httpUrl(raw: string | undefined | null): string | null {
  if (!raw) return null
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}
