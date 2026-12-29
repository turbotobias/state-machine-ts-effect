/** The code that saves, run in every order that two programs can take turns, with either of them dying anywhere. */
import { expect, it } from '@effect/vitest'
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import * as no from './index.ts'
import { Memory } from './Memory.ts'
import { explore } from './Prove.ts'
import { refuse } from './Shape.ts'

/** Two things to do, each with a job whose answer comes back. */
const Side = Schema.Literals(['No', 'Asked', 'Yes'])
const Told = Schema.TaggedUnion({ A: {}, B: {}, DidA: {}, DidB: {} })
const Todo = Schema.TaggedUnion({ DoA: {}, DoB: {} })
const SIDES = ['No', 'Asked', 'Yes'] as const
const pair = no.machine({ state: Schema.Struct({ a: Side, b: Side }), event: Told, job: Todo })({
  start: { a: 'No', b: 'No' },
  on: (s, e, _now, jobs) => {
    if (e._tag === 'A' && s.a === 'No') {
      jobs.push({ _tag: 'DoA' })
      return { ...s, a: 'Asked' }
    }
    if (e._tag === 'B' && s.b === 'No') {
      jobs.push({ _tag: 'DoB' })
      return { ...s, b: 'Asked' }
    }
    if (e._tag === 'DidA' && s.a === 'Asked') return { ...s, a: 'Yes' }
    if (e._tag === 'DidB' && s.b === 'Asked') return { ...s, b: 'Yes' }
    return s
  },
  ignores: ({ a, b }) => [
    ...(a === 'No' ? (['DidA'] as const) : (['A'] as const)),
    ...(a === 'Yes' ? (['DidA'] as const) : []),
    ...(b === 'No' ? (['DidB'] as const) : (['B'] as const)),
    ...(b === 'Yes' ? (['DidB'] as const) : []),
  ],
  breaks: {
    AsksOnce: ({ from, jobs }) => from.a !== 'No' && Array.some(jobs, (job) => job._tag === 'DoA'),
  },
  ends: ({ a, b }) => a === 'Yes' && b === 'Yes',
  saved: {
    table: 'pairs',
    states: Array.flatMap(SIDES, (a) => Array.map(SIDES, (b) => ({ a, b }))),
    jobs: [{ _tag: 'DoA' }, { _tag: 'DoB' }],
  },
})
const Pair = Effect.runSync(no.Proved.prove(pair))

/** What the store or the world said to a program, so that it can be brought back to where it was. */
type Said =
  | { readonly _tag: 'Read'; readonly row: Option.Option<no.Row> }
  | { readonly _tag: 'Save'; readonly did: boolean }
  | { readonly _tag: 'Late'; readonly ids: ReadonlyArray<string> }
  | { readonly _tag: 'Take'; readonly owed: Option.Option<no.Owed> }
  | { readonly _tag: 'Done' }
type Did = ReadonlyArray<string>
type Program = 'tells A' | 'tells B' | 'ticks'
interface Running {
  readonly program: Program
  readonly said: ReadonlyArray<Said>
  readonly ended: boolean
  readonly died: boolean
}
interface Both {
  readonly memory: Memory
  readonly did: Did
  readonly now: number
  readonly all: ReadonlyArray<Running>
}
const copied = (memory: Memory) => Object.assign(new Memory(), memory)
const running = (program: Program): Running => ({ program, said: [], ended: false, died: false })

/** Says again what it said, then does one thing more, and then stops the program there. */
const one_more = (b: Both, one: Running) => {
  const memory = copied(b.memory)
  const did = [...b.did]
  const said = [...one.said]
  let at = 0
  const stopped = no.Down.make({ table: 'pairs', cause: 'stopped' })
  const next = <T extends Said['_tag']>(tag: T, act: () => Extract<Said, { readonly _tag: T }>) =>
    Effect.suspend(() => {
      if (at === one.said.length) said.push(act())
      const it = said[at++]
      const is = (some: Said | undefined): some is Extract<Said, { readonly _tag: T }> =>
        some?._tag === tag
      return at <= one.said.length + 1 && is(it) ? Effect.succeed(it) : Effect.fail(stopped)
    })
  const rows = no.Rows.of({
    read: (table, id) =>
      Effect.map(
        next('Read', () => ({ _tag: 'Read', row: memory.read(table, id) })),
        ({ row }) => row,
      ),
    save: (table, id, was, to) =>
      Effect.map(
        next('Save', () => ({ _tag: 'Save', did: memory.save(table, id, was, to) })),
        (it) => it.did,
      ),
    late: (table, now) =>
      Effect.map(
        next('Late', () => ({ _tag: 'Late', ids: memory.late(table, now) })),
        ({ ids }) => ids,
      ),
    take: (table, now, again) =>
      Effect.map(
        next('Take', () => ({ _tag: 'Take', owed: memory.take(table, now, again) })),
        ({ owed }) => owed,
      ),
    done: (table, n) =>
      Effect.asVoid(
        next('Done', () => {
          memory.done(table, n)
          return { _tag: 'Done' }
        }),
      ),
  })
  const work = (_id: string, job: typeof Todo.Type) =>
    Effect.map(
      next('Done', () => {
        did.push(job._tag)
        return { _tag: 'Done' }
      }),
      (): typeof Told.Type => ({ _tag: job._tag === 'DoA' ? 'DidA' : 'DidB' }),
    )
  const program: Effect.Effect<unknown, no.Down | no.Missing | no.Unknown | no.Undone, no.Rows> = {
    'tells A': Pair.send('x', { _tag: 'A' }),
    'tells B': Pair.send('x', { _tag: 'B' }),
    ticks: Pair.tick(work),
  }[one.program]
  const nanos = BigInt(b.now) * 1_000_000n
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: () => b.now,
    currentTimeMillis: Effect.succeed(b.now),
    currentTimeNanosUnsafe: () => nanos,
    currentTimeNanos: Effect.succeed(nanos),
    monotonicTimeNanosUnsafe: () => nanos,
    monotonicTimeNanos: Effect.succeed(nanos),
    sleep: () => Effect.never,
  }
  const ended = Effect.runSync(
    program.pipe(
      Effect.as(true),
      Effect.catch((why) => (why === stopped ? Effect.succeed(false) : Effect.die(why))),
      Effect.provideService(no.Rows, rows),
      Effect.provideService(Clock.Clock, clock),
    ),
  )
  return { memory, did, running: { ...one, said, ended } }
}
const step = (b: Both, at: number): Both => {
  const one = Option.getOrThrow(Array.get(b.all, at))
  const after = one_more(b, one)
  return {
    ...b,
    memory: after.memory,
    did: after.did,
    all: Array.map(b.all, (other, i) => (i === at ? after.running : other)),
  }
}

/** Everybody has gone. One more comes by, twice, a minute apart, with nobody in its way: is all as it was promised? */
const afterwards = (b: Both): string | undefined => {
  let c = b
  for (let i = 0; i < 2; i++) {
    c = { ...c, now: c.now + 60_000, all: [...c.all, running('ticks')] }
    while (c.all.at(-1)?.ended === false) c = step(c, c.all.length - 1)
  }
  const row = Option.getOrThrow(c.memory.read('pairs', 'x'))
  const { a, b: other } = Effect.runSync(Pair.open(row.text)).state
  if (c.memory.jobs.length > 0) return 'a job is never done'
  if (
    Array.some(
      b.all,
      (one) =>
        one.ended &&
        ((one.program === 'tells A' && a === 'No') ||
          (one.program === 'tells B' && other === 'No')),
    )
  )
    return 'it said that it was saved, and it was not'
  if (a === 'Asked' || other === 'Asked') return 'a job is lost'
  if (c.did.includes('DoA') !== (a === 'Yes') || c.did.includes('DoB') !== (other === 'Yes'))
    return 'a job was done for what never happened'
  return undefined
}
const crowd = (programs: ReadonlyArray<Program>) => {
  const memory = new Memory()
  memory.save('pairs', 'x', Option.none(), {
    text: '{"a":"No","b":"No"}',
    due: Option.none(),
    jobs: [],
  })
  const all = explore<Both>(
    [{ memory, did: [], now: 0, all: Array.map(programs, running) }],
    // @effect-diagnostics-next-line globalJson:off Only a name for it, of plain values.
    (b) => JSON.stringify(b),
    (b) => {
      const alive = Array.flatMap(b.all, (one, i) => (one.ended || one.died ? [] : [i]))
      const wrong = alive.length === 0 ? afterwards(b) : undefined
      if (wrong !== undefined) return refuse(wrong)
      return [
        ...(b.now === 0 ? [['a minute', { ...b, now: 60_000 }] as const] : []),
        ...Array.flatMap(alive, (at) => [
          [`${at} goes on`, step(b, at)] as const,
          [
            `${at} dies`,
            { ...b, all: Array.map(b.all, (one, i) => (i === at ? { ...one, died: true } : one)) },
          ] as const,
        ]),
      ]
    },
  )
  expect(all.length).toBeGreaterThan(20)
}
it('two tell it something, and either dies anywhere', () => crowd(['tells A', 'tells B']))
it('two tell it the same', () => crowd(['tells A', 'tells A']))
it('one tells it something while another does the jobs', () => crowd(['tells A', 'ticks']))
it('two do the jobs', () => crowd(['tells A', 'ticks', 'ticks']))
