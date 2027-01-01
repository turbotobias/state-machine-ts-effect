/** What the cloud holds while the search index is swapped. Alchemy makes it so. */
import * as Cloudflare from '@alchemy.run/cloudflare'
import * as Alchemy from 'alchemy'
import * as Alchemist from 'alchemy/Alchemist'
import * as Effect from 'effect/Effect'

import * as machine from '../src/index.ts'
import { swap, type Swap } from './swap.ts'

const small = Cloudflare.Vectorize.Index('Small', { dimensions: 768 })
const large = Cloudflare.Vectorize.Index('Large', { dimensions: 1024 })
const site = Effect.fnUntraced(function* (index: typeof small) {
  const SEARCH = yield* index
  return yield* Cloudflare.Worker('Site', { main: './site.ts', env: { SEARCH } })
})

/** What there is in each state, and what the site searches. */
export const holds = Effect.fnUntraced(function* (s: Swap) {
  switch (s._tag) {
    case 'Old':
    case 'Back':
      return yield* site(small)
    case 'Filling':
      yield* large
      return yield* site(small)
    case 'Trying':
      yield* small
      return yield* site(large)
    case 'New':
      return yield* site(large)
  }
})

/** Makes the cloud what the state says. */
export const deploy = Effect.fnUntraced(function* (s: Swap) {
  const on = { providers: Cloudflare.providers(), state: Cloudflare.state() }
  const stack = Alchemy.Stack('shop', on, holds(s))
  const plan = yield* Alchemist.plan({ operation: 'deploy', stack, stage: 'live' })
  yield* Alchemist.apply(plan)
}, Effect.scoped)

export const swaps = machine.kept(swap)

/** Every minute. `deploy` and `fill` may fail: then they are tried again. */
export const tick = <X, R, Y, Q>(
  deploy: (s: Swap) => Effect.Effect<void, X, R>,
  fill: Effect.Effect<void, Y, Q>,
) =>
  swaps.tick(
    Effect.fnUntraced(function* (id, job) {
      const s = yield* swaps.look(id)
      if (job._tag === 'Deploy') return yield* deploy(s)
      if (s._tag !== 'Filling') return
      yield* fill
      return { _tag: 'Filled' as const }
    }),
  )
