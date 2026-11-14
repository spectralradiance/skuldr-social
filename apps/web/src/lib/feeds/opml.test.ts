import { describe, expect, it } from 'vitest'
import { buildOpml, parseOpml } from './opml'

const NESTED = `<?xml version="1.0"?>
<opml version="2.0"><body>
  <outline text="News">
    <outline text="Tech">
      <outline text="Ars" xmlUrl="https://ars.example/feed" htmlUrl="https://ars.example/"/>
    </outline>
  </outline>
  <outline title="Comics" text="ignored" xmlUrl="https://comic.example/rss" category="/Fun, Daily"/>
</body></opml>`

describe('parseOpml', () => {
  it('turns folders and category attributes into tags', () => {
    expect(parseOpml(NESTED)).toEqual([
      {
        title: 'Ars',
        xmlUrl: 'https://ars.example/feed',
        htmlUrl: 'https://ars.example/',
        tags: ['News', 'Tech'],
      },
      {
        title: 'Comics',
        xmlUrl: 'https://comic.example/rss',
        htmlUrl: null,
        tags: ['Fun', 'Daily'],
      },
    ])
  })

  it('returns nothing for a document without outlines', () => {
    expect(parseOpml('<opml version="2.0"><body/></opml>')).toEqual([])
  })
})

describe('buildOpml', () => {
  it('round-trips through parseOpml, escaping as it goes', () => {
    const entries = [
      {
        title: 'Q&A <weekly>',
        xmlUrl: 'https://x.example/feed?a=1&b="2"',
        htmlUrl: null,
        tags: ['News', 'Tech'],
      },
      { title: null, xmlUrl: 'https://y.example/rss', htmlUrl: 'https://y.example/', tags: [] },
    ]
    expect(parseOpml(buildOpml('Mine', entries))).toEqual([
      entries[0],
      { ...entries[1], title: 'https://y.example/rss' },
    ])
  })
})
