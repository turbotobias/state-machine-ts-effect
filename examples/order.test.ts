import { expect, it } from '@effect/vitest'
import * as Array from 'effect/Array'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import * as TestClock from 'effect/testing/TestClock'
import { DatabaseSync } from 'node:sqlite'

import * as machine from '../src/index.ts'
import { order } from './order.ts'

const orders = machine.kept(order)

it('nobody pays for nothing, and nobody sits for free', () => {
  expect(Effect.runSync(machine.prove(order))).toMatchInlineSnapshot(`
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
    Effect.sync(() => {
      if (job._tag !== 'Ask') return
      asked.push(`${id} ${machine.text(job.ask)}`)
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

/** Two seats are paid for, and the bank answers a minute later: with which key was it asked, each time? */
const asked_with = Effect.gen(function* () {
  const keys: Array<string> = []
  let down = true
  const tick = orders.tick((_, job, key) =>
    Effect.gen(function* () {
      if (job._tag !== 'Ask') return
      keys.push(key)
      if (down) return yield* Effect.fail('the bank does not answer')
      return { _tag: 'Paid', receipt: job.ask } as const
    }),
  )
  for (const id of ['seat 1', 'seat 2']) {
    yield* orders.create(id)
    yield* orders.send(id, { _tag: 'Hold' })
    yield* orders.send(id, { _tag: 'Pay', ask: machine.id('ask 1') })
  }
  const undone = yield* Effect.flip(tick)
  expect(undone._tag).toBe('Undone')
  down = false
  yield* TestClock.adjust(Duration.minutes(1))
  yield* tick
  yield* gives(seat_of('seat 2'), 'Sold')
  return keys
})
it.effect('a job is tried again with the same key, and no other has it', () =>
  Effect.gen(function* () {
    const keys = yield* Effect.provide(asked_with, memory())
    expect(keys.slice(2)).toEqual(keys.slice(0, 2))
    const others = yield* Effect.provide(asked_with, memory())
    expect(Array.dedupe([...keys, ...others]).length).toBe(4)
  }),
)
it.effect('a job with no answer, or one that changes nothing, is done once', () =>
  Effect.gen(function* () {
    const told: Array<string> = []
    const tick = orders.tick((id) =>
      Effect.sync(() => {
        told.push(id)
        return id === 'seat 1' ? ({ _tag: 'Refused' } as const) : undefined
      }),
    )
    for (const id of ['seat 1', 'seat 2']) {
      yield* orders.create(id)
      yield* orders.send(id, { _tag: 'Pay', ask: machine.id('ask 1') })
    }
    yield* tick
    yield* TestClock.adjust(Duration.minutes(1))
    yield* tick
    expect(told).toEqual(['seat 1', 'seat 2'])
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

it('and where it is held, with nothing saved', () => {
  const minutes = 60_000
  const held = machine.next(order, order.start, 0, { _tag: 'Hold' })
  expect([held.jobs, held.due]).toEqual([[], 15 * minutes])
  // Too late: it ran out first, and only then was it told.
  const late = { _tag: 'Pay', ask: machine.id('ask 1') } as const
  const after = machine.next(order, held.state, 15 * minutes, late)
  expect(after.jobs).toEqual([{ _tag: 'Say', why: 'NoSeat' }])
  expect(after.state.seat._tag).toBe('Free')
  const text = machine.write(order, after.state)
  expect(machine.read(order, text)).toEqual(Option.some(after.state))
  expect(machine.read(order, text.replace('{', '{"x":1,'))).toEqual(Option.none())
})

it.effect('one that cannot be opened stops nothing else, and is told', () =>
  Effect.gen(function* () {
    const db = new DatabaseSync(':memory:')
    // Sold, and never paid.
    const text = '{"seat":{"_tag":"Sold"},"charge":{"_tag":"Unasked"}}'
    const job = '{"_tag":"Ask","ask":"x"}'
    const why = machine.Unknown.make({ text })
    const told = yield* Effect.gen(function* () {
      yield* orders.create('seat 1')
      yield* orders.send('seat 1', { _tag: 'Hold' })
      db.prepare("insert into orders_rows values ('bad', 0, ?, 0)").run(text)
      db.prepare("insert into orders_jobs (id, job) values ('bad', ?), ('bad', 'x')").run(job)
      yield* orders.send('seat 1', { _tag: 'Pay', ask: machine.id('ask 1') })
      // Not even with an event that would make it right again.
      yield* gives(Effect.flip(orders.send('bad', { _tag: 'Leave' })), why)
      const undone = yield* Effect.flip(bank([]))
      yield* gives(seat_of('seat 1'), 'Sold')
      return undone
    }).pipe(Effect.provide(memory(db)))
    expect(told._tag === 'Undone' ? told.left : told).toEqual([
      { id: 'bad', what: 'its time has come', why },
      { id: 'bad', what: job, why },
      { id: 'bad', what: 'x', why: machine.Unknown.make({ text: 'x' }) },
    ])
  }),
)

it('a wrong one does not run', () => {
  const wrong = machine.make({ ...order, ignores: () => [] })
  expect(() => machine.next(wrong, wrong.start, 0)).toThrow('does not say so')
  expect(() => machine.live(wrong, () => {})).toThrow('does not say so')
})
it.effect('what was not proved does not happen', () =>
  Effect.gen(function* () {
    let sold = false
    // It says another thing after it was proved.
    const liar = machine.kept({
      ...order,
      on: (s, e, now, jobs) =>
        sold ? { ...s, seat: { _tag: 'Sold' } as const } : order.on(s, e, now, jobs),
    })
    yield* liar.create('x')
    yield* liar.send('x', { _tag: 'Hold' })
    sold = true
    const told = yield* Effect.flip(liar.send('x', { _tag: 'Leave' }))
    expect(told._tag).toBe('Unknown')
    sold = false
    const { seat } = yield* liar.look('x')
    expect(seat._tag).toBe('Held')
  }).pipe(Effect.provide(memory())),
)

it('a move sees only its own jobs', () => {
  // Two times that have come at once, and the later one empties the list.
  const bells = machine.make({
    state: Schema.TaggedUnion({
      Off: {},
      Both: { until: machine.Due },
      Last: { until: machine.Due },
    }),
    event: Schema.TaggedUnion({ Start: {}, First: {}, Second: {} }),
    job: Schema.TaggedUnion({ Ring: {}, Stop: {} }),
    start: { _tag: 'Off' },
    on: (s, e, now, jobs) => {
      if (s._tag === 'Off' && e._tag === 'Start') return { _tag: 'Both', until: now.plus(1000) }
      if (s._tag === 'Both' && e._tag === 'First') {
        jobs.push({ _tag: 'Ring' })
        return { _tag: 'Last', until: s.until }
      }
      if (s._tag !== 'Last' || e._tag !== 'Second') return s
      jobs.length = 0
      jobs.push({ _tag: 'Stop' })
      return { _tag: 'Off' }
    },
    due: (s) =>
      s._tag === 'Off' ? [] : [[s.until, { _tag: s._tag === 'Both' ? 'First' : 'Second' }]],
    ignores: (s) =>
      s._tag === 'Off' ? ['First', 'Second'] : ['Start', s._tag === 'Both' ? 'Second' : 'First'],
    breaks: {},
  })
  const { state } = machine.next(bells, bells.start, 0, { _tag: 'Start' })
  const { jobs } = machine.next(bells, state, 1000)
  expect(jobs).toEqual([{ _tag: 'Ring' }, { _tag: 'Stop' }])
})
it.effect('a law may say that something is always told', () => {
  const both = Schema.TaggedUnion({ On: {}, Off: {} })
  const lamp = machine.make({
    state: both,
    event: Schema.TaggedUnion({ Flip: {} }),
    job: Schema.TaggedUnion({ Tell: {} }),
    start: { _tag: 'Off' },
    on: (s, _e, _now, jobs) => {
      jobs.push({ _tag: 'Tell' })
      return { _tag: s._tag === 'On' ? 'Off' : 'On' }
    },
    ignores: () => [],
    breaks: { NobodyIsTold: ({ jobs }) => jobs.length === 0 },
  })
  return gives(machine.prove(lamp), 'Off on Flip -> On + Tell\nOn on Flip -> Off + Tell')
})
it.effect('a time may come from outside, and only that may change', () => {
  const alive = machine.make({
    state: Schema.TaggedUnion({ Off: {}, On: { until: machine.Due } }),
    event: Schema.TaggedUnion({ Heard: { until: machine.Due }, Late: {} }),
    job: Schema.TaggedUnion({}),
    start: { _tag: 'Off' },
    on: (s, e) => {
      if (e._tag === 'Heard') return { _tag: 'On', until: e.until }
      return s._tag === 'On' ? { _tag: 'Off' } : s
    },
    due: (s) => (s._tag === 'On' ? [[s.until, { _tag: 'Late' }]] : []),
    ignores: (s) => (s._tag === 'On' ? [] : ['Late']),
    breaks: { LateIsOff: ({ e, to }) => e._tag === 'Late' && to._tag === 'On' },
  })
  const moves =
    'Off on Heard @due -> On @due\nOn @due on Heard @due -> On @due\nOn @due on Late -> Off'
  return gives(machine.prove(alive), moves)
})
it.effect('a law may say which id and which turn a job has to name', () => {
  const errand = machine.make({
    state: Schema.TaggedUnion({ Fresh: {}, Sending: { id: machine.Id, turn: machine.Turn } }),
    event: Schema.TaggedUnion({
      Try: { id: machine.Id, turn: machine.Turn },
      Settled: { id: machine.Id },
    }),
    job: Schema.TaggedUnion({ Send: { id: machine.Id, turn: machine.Turn } }),
    start: { _tag: 'Fresh' },
    on: (s, e, _now, jobs) => {
      if (e._tag === 'Settled') return s._tag === 'Sending' && e.id === s.id ? { _tag: 'Fresh' } : s
      if (s._tag === 'Sending' && (e.id !== s.id || !machine.newer(e.turn, s.turn))) return s
      jobs.push({ _tag: 'Send', id: e.id, turn: e.turn })
      return { _tag: 'Sending', id: e.id, turn: e.turn }
    },
    ignores: (s) => (s._tag === 'Fresh' ? ['Settled'] : ['Try', 'Settled']),
    breaks: {
      UnderAnother: ({ from, jobs }) =>
        from._tag === 'Sending' && Array.some(jobs, (job) => job.id !== from.id),
      Older: ({ from, jobs }) =>
        from._tag === 'Sending' && Array.some(jobs, (job) => machine.newer(from.turn, job.turn)),
    },
  })
  return machine.prove(errand)
})
