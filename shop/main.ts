#!/usr/bin/env node
/** A program that sells seats: `main.ts buy rows.db a 100` or `main.ts work rows.db`. Kill it whenever you like. */
import { NodeRuntime } from '@effect/platform-node'
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { DatabaseSync } from 'node:sqlite'

import { order } from '../examples/order.ts'
import * as machine from '../src/index.ts'

const [what = 'start', file = '', who = '', many = '0'] = process.argv.slice(2)

/** `ahead` ms from now, to see what a later program does. */
const Ahead = (ahead: number) =>
  Clock.Clock.pipe(
    Effect.map((clock): Clock.Clock => {
      const now = () => clock.currentTimeMillisUnsafe() + ahead
      return {
        currentTimeMillisUnsafe: now,
        currentTimeMillis: Effect.sync(now),
        currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
        currentTimeNanos: clock.currentTimeNanos,
        monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
        monotonicTimeNanos: clock.monotonicTimeNanos,
        sleep: (time) => clock.sleep(time),
      }
    }),
    Layer.effect(Clock.Clock),
  )
const Rows = Layer.suspend(() => machine.sqlite(new DatabaseSync(file)))

const shop = Effect.gen(function* () {
  const from = yield* Clock.monotonicTimeNanos
  const orders = machine.kept(order)
  if (what === 'buy')
    return yield* Effect.forEach(
      Array.range(0, Number(many) - 1),
      Effect.fnUntraced(function* (i) {
        const id = `${who}${i}`
        yield* orders.create(id)
        yield* orders.send(id, { _tag: 'Hold' })
        yield* Console.log(`held ${id}`)
        yield* orders.send(id, { _tag: 'Pay', ask: machine.id(`ask-${id}`) })
        yield* Console.log(`paying ${id}`)
      }),
      { concurrency: 1, discard: true },
    ).pipe(Effect.provide(Rows))
  if (what === 'work')
    return yield* orders
      .tick((id, job, key) =>
        Effect.gen(function* () {
          if (job._tag !== 'Ask') return
          yield* Console.log(`asked ${id} ${machine.text(job.ask)} ${key}`)
          return { _tag: 'Paid', receipt: job.ask } as const
        }),
      )
      .pipe(Effect.provide(Layer.merge(Rows, Ahead(Number(who)))))
  yield* machine.prove(order)
  yield* Console.log(`proved in ${((yield* Clock.monotonicTimeNanos) - from) / 1_000n} us`)
})
NodeRuntime.runMain(shop)
