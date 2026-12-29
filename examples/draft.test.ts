import { expect, it } from '@effect/vitest'
import * as Effect from 'effect/Effect'

import * as no from '../no/index.ts'
import { draft } from './draft.ts'

it.effect('the newest text is what is kept', () =>
  Effect.gen(function* () {
    const { moves } = yield* no.Proved.prove(draft)
    expect(moves).toMatchInlineSnapshot(`
      "Empty on Wrote ~1 -> Saved ~1 + Keep
      Saved ~1 on Wrote ~2 -> Saved ~2 + Keep
      Saved ~1 on Clear -> Empty"
    `)
  }),
)
