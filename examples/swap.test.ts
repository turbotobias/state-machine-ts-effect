import { expect, it } from '@effect/vitest'
import * as Effect from 'effect/Effect'

import * as machine from '../src/index.ts'
import { swap } from './swap.ts'

it.effect('the search never stops', () =>
  Effect.gen(function* () {
    const moves = yield* machine.prove(swap)
    expect(moves).toMatchInlineSnapshot(`
      "Old on Start -> Filling @due + Deploy + Fill
      Filling @due on Filled -> Trying @due + Deploy
      Filling @due on Bad -> Back + Deploy
      Filling @due on Late -> Back + Deploy
      Trying @due on Bad -> Back + Deploy
      Trying @due on Late -> New + Deploy"
    `)
  }),
)
