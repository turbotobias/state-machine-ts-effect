import { expect, it } from '@effect/vitest'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as TestClock from 'effect/testing/TestClock'
import { DatabaseSync } from 'node:sqlite'

import * as machine from '../src/index.ts'
import { order } from './order.ts'

const orders = Effect.runSync(order)

it('nobody pays for nothing, and nobody sits for free', () => {
  expect(orders.moves).toMatchInlineSnapshot(`
    "Free Unasked on Hold -> Held @due Unasked
    Free Unasked on Pay #1 -> Free Unasked + Say NoSeat
    Free Unasked on Paid #1 -> Free Unasked + GiveBack #1
    Held @due Unasked on Leave -> Free Unasked
    Held @due Unasked on Pay #1 -> Held @due Asked #1 + Ask #1
    Held @due Unasked on Paid #1 -> Held @due Unasked + GiveBack #1
    Held @due Unasked on Late -> Free Unasked
    Held @due Asked #1 on Leave -> Held @due Asked #1 + Say OnItsWay
    Held @due Asked #1 on Pay #1 -> Held @due Asked #1 + Say OnItsWay
    Held @due Asked #1 on Pay #2 -> Held @due Asked #2 again + Ask #2
    Held @due Asked #1 on Paid #1 -> Sold Taken #1
    Held @due Asked #1 on Paid #2 -> Sold Taken #2
    Held @due Asked #1 on Refused -> Held @due Unasked
    Held @due Asked #1 on Late -> Held @due Asked #1
    Held @due Asked #1 again on Leave -> Held @due Asked #1 again + Say OnItsWay
    Held @due Asked #1 again on Pay #1 -> Held @due Asked #1 again + Say OnItsWay
    Held @due Asked #1 again on Pay #2 -> Held @due Asked #1 again + Say OnItsWay
    Held @due Asked #1 again on Paid #1 -> Sold Taken #1
    Held @due Asked #1 again on Paid #2 -> Sold Taken #2
    Held @due Asked #1 again on Refused -> Held @due Unasked
    Held @due Asked #1 again on Late -> Held @due Asked #1 again
    Sold Taken #1 on Hold -> Sold Taken #1 + Say AlreadyTaken
    Sold Taken #1 on Leave -> Free Unasked + GiveBack #1
    Sold Taken #1 on Pay #1 -> Sold Taken #1 + Say AlreadyPaid
    Sold Taken #1 on Pay #2 -> Sold Taken #1 + Say AlreadyPaid
    Sold Taken #1 on Paid #2 -> Sold Taken #1 + GiveBack #2"
  `)
})

const memory = (db = new DatabaseSync(':memory:')) => machine.sqlite(db)
/** That this gives that. */
const gives = <A, X, R>(what: Effect.Effect<A, X, R>, wanted: unknown) =>
  Effect.map(what, (got) => expect(got).toEqual(wanted))

/** The bank says yes to everything, and `asked` keeps what it was asked. */
const bank = (asked: Array<string>) =>
  orders.tick((id, job) =>
    Effect.gen(function* () {
      if (job._tag !== 'Ask') return
      const ask = yield* machine.text(job.ask)
      asked.push(`${id} ${ask}`)
      return { _tag: 'Paid', receipt: job.ask } as const
    }),
  )

const seat_of = (id: string) => Effect.map(orders.look(id), ({ seat }) => seat._tag)

it.effect('it is saved, and does what it owes', () =>
  Effect.gen(function* () {
    yield* gives(orders.create('seat 1'), true)
    yield* gives(orders.create('seat 1'), false)
    yield* orders.send('seat 1', { _tag: 'Hold' })
    yield* orders.send('seat 1', { _tag: 'Pay', ask: machine.id('ask 1') })
    const asked: Array<string> = []
    yield* bank(asked)
    yield* bank(asked)
    expect(asked).toEqual(['seat 1 ask 1'])
    yield* gives(seat_of('seat 1'), 'Sold')
  }).pipe(Effect.provide(memory())),
)

it.effect('a hold runs out by itself', () =>
  Effect.gen(function* () {
    const db = new DatabaseSync(':memory:')
    yield* Effect.gen(function* () {
      yield* orders.create('seat 1')
      yield* orders.send('seat 1', { _tag: 'Hold' })
      yield* TestClock.adjust(Duration.minutes(15))
      yield* bank([])
    }).pipe(Effect.provide(memory(db)))
    expect({ ...db.prepare('select row, due from orders_rows').get() }).toEqual({
      row: '{"seat":{"_tag":"Free"},"charge":{"_tag":"Unasked"}}',
      due: null,
    })
  }),
)

it.effect('and where it is held, with nothing saved', () =>
  Effect.gen(function* () {
    const seat = orders.hold()
    yield* gives(seat.hear({ _tag: 'Hold' }), [])
    expect(seat.due).toEqual(Option.some(15 * 60_000))
    yield* TestClock.adjust(Duration.minutes(15))
    // Too late: it ran out first, and only then was it told.
    const late = seat.hear({ _tag: 'Pay', ask: machine.id('ask 1') })
    yield* gives(late, [{ _tag: 'Say', why: 'NoSeat' }])
    expect(seat.state.seat._tag).toBe('Free')
  }),
)

it.effect('one that cannot be opened stops nothing else, and is told', () =>
  Effect.gen(function* () {
    const db = new DatabaseSync(':memory:')
    // Sold, and never paid.
    const text = '{"seat":{"_tag":"Sold"},"charge":{"_tag":"Unasked"}}'
    const job = '{"_tag":"Ask","ask":"x"}'
    const told = yield* Effect.gen(function* () {
      yield* orders.create('seat 1')
      yield* orders.send('seat 1', { _tag: 'Hold' })
      db.prepare("insert into orders_rows values ('bad', 0, ?, 0)").run(text)
      db.prepare("insert into orders_jobs (id, job) values ('bad', ?), ('bad', 'x')").run(job)
      yield* orders.send('seat 1', { _tag: 'Pay', ask: machine.id('ask 1') })
      const undone = yield* Effect.flip(bank([]))
      yield* gives(seat_of('seat 1'), 'Sold')
      return undone
    }).pipe(Effect.provide(memory(db)))
    const why = machine.Unknown.make({ text })
    expect(told._tag === 'Undone' ? told.left : told).toEqual([
      { id: 'bad', what: 'its time has come', why },
      { id: 'bad', what: job, why },
      { id: 'bad', what: 'x', why: machine.Unknown.make({ text: 'x' }) },
    ])
  }),
)
