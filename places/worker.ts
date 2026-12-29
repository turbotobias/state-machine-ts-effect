/** Seats and bells in Cloudflare: all of them in D1, or in a Durable Object that wakes itself. */
import type {
  D1Database,
  DurableObjectNamespace,
  DurableObjectState,
} from '@cloudflare/workers-types'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'

import { order } from '../examples/order.ts'
import * as machine from '../src/index.ts'
import { said } from './talk.ts'

/** It rings a moment after it is set. */
const bell = machine.prove({
  state: Schema.TaggedUnion({ Quiet: {}, Set: { until: machine.Due }, Rings: {}, Rung: {} }),
  event: Schema.TaggedUnion({ Set: {}, Come: {}, Heard: {} }),
  job: Schema.TaggedUnion({ Ring: {} }),
  start: { _tag: 'Quiet' },
  on: (s, e, now, jobs) => {
    if (s._tag === 'Quiet' && e._tag === 'Set')
      return { _tag: 'Set', until: now.plus(Duration.millis(300)) }
    if (s._tag === 'Set' && e._tag === 'Come') {
      jobs.push({ _tag: 'Ring' })
      return { _tag: 'Rings' }
    }
    return s._tag === 'Rings' && e._tag === 'Heard' ? { _tag: 'Rung' } : s
  },
  due: (s) => (s._tag === 'Set' ? [[s.until, { _tag: 'Come' }]] : []),
  ignores: (s) => {
    switch (s._tag) {
      case 'Quiet':
        return ['Come', 'Heard']
      case 'Set':
        return ['Set', 'Heard']
      case 'Rings':
        return ['Set', 'Come']
      case 'Rung':
        return ['Set', 'Come', 'Heard']
    }
  },
  breaks: { RingsWhenItsTimeHasCome: ({ e, jobs }) => e._tag !== 'Come' && jobs.length > 0 },
  ends: (s) => s._tag === 'Rung',
  saved: {
    table: 'bells',
    states: [{ _tag: 'Quiet' }, { _tag: 'Set', until: 0 }, { _tag: 'Rings' }, { _tag: 'Rung' }],
    jobs: [{ _tag: 'Ring' }],
  },
})
const orders = Effect.runSync(order)
const bells = Effect.runSync(bell)

/** The bank says yes to everything. */
const tick = Effect.all(
  [
    orders.tick((_, job) =>
      Effect.succeed(job._tag === 'Ask' ? { _tag: 'Paid', receipt: job.ask } : undefined),
    ),
    bells.tick(() => Effect.succeed({ _tag: 'Heard' })),
  ],
  { concurrency: 1, discard: true },
)
const answer = Effect.fnUntraced(function* (url: URL) {
  const id = url.searchParams.get('id') ?? ''
  switch (url.pathname) {
    case '/talk':
      return yield* said(Number(id))
    case '/buy': {
      yield* orders.create(id)
      yield* orders.send(id, { _tag: 'Hold' })
      return (yield* orders.send(id, { _tag: 'Pay', ask: machine.id(`ask ${id}`) })).seat._tag
    }
    case '/seat':
      return (yield* orders.look(id)).seat._tag
    case '/set':
      yield* bells.create(id)
      return (yield* bells.send(id, { _tag: 'Set' }))._tag
    case '/both': {
      // At the same moment, so that each finds that no alarm is set. The one that is due first is the last to say so.
      yield* orders.create(id)
      yield* bells.create(id)
      const all = [bells.send(id, { _tag: 'Set' }), orders.send(id, { _tag: 'Hold' })]
      yield* Effect.all(all, { concurrency: 'unbounded' })
      return 'Set'
    }
    case '/bell':
      return (yield* bells.look(id))._tag
    default:
      yield* tick
      return 'ticked'
  }
})
const respond = (url: string, rows: ReturnType<typeof machine.sqlite>) =>
  answer(new URL(url)).pipe(
    Effect.catch((why) => Effect.succeed(`${why._tag} ${String(why)}`)),
    // @effect-diagnostics-next-line strictEffectProvide:off This is where a request comes in.
    Effect.provide(rows),
    Effect.map((text) => new Response(text)),
    Effect.runPromise,
  )

export class Shop {
  readonly #sql: DurableObjectState['storage']['sql']
  readonly #rows: ReturnType<typeof machine.durable>
  constructor(ctx: DurableObjectState) {
    this.#sql = ctx.storage.sql
    this.#rows = machine.durable(ctx.storage)
  }
  fetch(request: Request) {
    // As it is, and nobody wakes it by looking.
    return new URL(request.url).pathname === '/peek'
      ? Response.json([...this.#sql.exec('select row from bells_rows')])
      : respond(request.url, this.#rows)
  }
  alarm() {
    return tick.pipe(Effect.provide(this.#rows), Effect.runPromise)
  }
}
interface Env {
  readonly DB: D1Database
  readonly SHOP: DurableObjectNamespace
}
export default {
  fetch: (request: Request, env: Env) => {
    const shop = new URL(request.url).searchParams.get('shop')
    return shop === null
      ? respond(request.url, machine.d1(env.DB))
      : env.SHOP.getByName(shop).fetch(request.url)
  },
}
