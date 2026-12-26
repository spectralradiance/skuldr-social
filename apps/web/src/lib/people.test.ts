import { describe, expect, it } from 'vitest'
import { interleave } from './people'

const person = (did: string) => ({ did, handle: did, name: did, avatar: null, bio: null })
const lists = [['a', 'b', 'c'].map(person), ['b', 'd'].map(person)]

describe('interleave', () => {
  it('takes turns between lists and drops repeats', () => {
    expect(interleave(lists, new Set(), 10).map((p) => p.did)).toEqual(['a', 'b', 'd', 'c'])
  })

  it('leaves out people to skip, and stops at the limit', () => {
    expect(interleave(lists, new Set(['a']), 2).map((p) => p.did)).toEqual(['b', 'd'])
    expect(interleave([], new Set(), 5)).toEqual([])
  })
})
