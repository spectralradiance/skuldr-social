import { describe, expect, it } from 'vitest'
import { isUnsuggestable, readEmbed } from './embed'

const image = (n: number) => ({ thumb: `t${n}`, fullsize: `f${n}`, alt: `alt ${n}` })

describe('isUnsuggestable', () => {
  it('turns away sensitive and spam accounts only', () => {
    expect(isUnsuggestable([{ val: 'sexual' }])).toBe(true)
    expect(isUnsuggestable([{ val: 'spam' }])).toBe(true)
    expect(isUnsuggestable([{ val: '!no-unauthenticated' }])).toBe(false)
    expect(isUnsuggestable()).toBe(false)
  })
})

describe('readEmbed', () => {
  it('keeps every picture, with its alt text', () => {
    expect(readEmbed({ images: [image(1), image(2)] })).toEqual({
      images: [
        { thumb: 't1', full: 'f1', alt: 'alt 1' },
        { thumb: 't2', full: 'f2', alt: 'alt 2' },
      ],
      imageUrl: 't1',
      linkTitle: null,
    })
  })

  it('finds the pictures of a post that also quotes another', () => {
    expect(readEmbed({ media: { images: [image(1)] } }).images).toHaveLength(1)
  })

  it('uses the still of a video or link card', () => {
    expect(readEmbed({ thumbnail: 'v' })).toMatchObject({ images: [], imageUrl: 'v' })
    expect(readEmbed({ external: { thumb: 'c', title: 'Card' } })).toMatchObject({
      imageUrl: 'c',
      linkTitle: 'Card',
    })
  })

  it('shows nothing from a post labelled sensitive, unless the label was withdrawn', () => {
    const embed = { images: [image(1)] }
    expect(readEmbed(embed, [{ val: 'porn' }])).toMatchObject({ images: [], imageUrl: null })
    expect(readEmbed(embed, [{ val: 'porn', neg: true }]).images).toHaveLength(1)
    expect(readEmbed(embed, [{ val: 'spam' }]).images).toHaveLength(1)
  })

  it('copes with no embed', () => {
    expect(readEmbed(undefined)).toEqual({ images: [], imageUrl: null, linkTitle: null })
  })
})
