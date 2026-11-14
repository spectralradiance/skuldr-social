import { describe, expect, it } from 'vitest'
import { firstImage, httpUrl, toPlainText } from './text'

describe('toPlainText', () => {
  it('strips tags, scripts and styles, and collapses whitespace', () => {
    const html = '<style>p{}</style><p>Hello\n  <b>world</b></p><script>alert(1)</script>'
    expect(toPlainText(html)).toBe('Hello world')
  })

  it('decodes named, decimal and hex entities', () => {
    expect(toPlainText('Fish &amp; chips &#39;n&#x27; peas&nbsp;!')).toBe("Fish & chips 'n' peas !")
  })

  it('leaves unknown entities alone', () => {
    expect(toPlainText('&bogus; ok')).toBe('&bogus; ok')
  })

  it('truncates to the limit with an ellipsis, dropping a trailing space', () => {
    expect(toPlainText('one two three four', 10)).toBe('one two t…')
    expect(toPlainText('one two three four', 9)).toBe('one two…')
  })

  it('returns null for empty or tag-only input', () => {
    expect(toPlainText(null)).toBeNull()
    expect(toPlainText('<br/> <img src="x">')).toBeNull()
  })
})

describe('firstImage', () => {
  it('finds the first http(s) image', () => {
    expect(
      firstImage(
        '<p><img alt="" src="https://a.example/1.png"><img src="https://a.example/2.png">',
      ),
    ).toBe('https://a.example/1.png')
  })

  it('ignores relative and data: sources', () => {
    expect(firstImage('<img src="/local.png">')).toBeNull()
    expect(firstImage('<img src="data:image/png;base64,AAAA">')).toBeNull()
  })
})

describe('httpUrl', () => {
  it('keeps http and https links', () => {
    expect(httpUrl('https://example.com/a b')).toBe('https://example.com/a%20b')
  })

  it('rejects other schemes and junk', () => {
    expect(httpUrl('javascript:alert(1)')).toBeNull()
    expect(httpUrl('not a url')).toBeNull()
    expect(httpUrl(undefined)).toBeNull()
  })
})
