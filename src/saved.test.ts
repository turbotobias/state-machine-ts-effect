/** The code that saves, run in every order that programs can take turns, with any of them dying anywhere. */
import { expect, it } from '@effect/vitest'
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import { DatabaseSync } from 'node:sqlite'

import * as machine from './index.ts'
import { refuse } from './Machine.ts'
import { explore } from './Prove.ts'

/** Two things to do, each with a job whose answer comes back. The second one waits half a minute first. */
const A = Schema.Literals(['No', 'Asked', 'Yes'])
const B = Schema.TaggedUnion({ No: {}, Waits: { until: machine.Due }, Asked: {}, Yes: {} })
const Told = Schema.TaggedUnion({ A: {}, B: {}, Late: {}, DidA: {}, DidB: {} })
const Todo = Schema.TaggedUnion({ DoA: {}, DoB: {} })
const pair = machine.make({
  state: Schema.Struct({ a: A, b: B }),
  event: Told,
  job: Todo,
  start: { a: 'No', b: { _tag: 'No' } },
  on: (s, e, now, jobs) => {
    if (e._tag === 'A' && s.a === 'No') {
      jobs.push({ _tag: 'DoA' })
      return { ...s, a: 'Asked' }
    }
    if (e._tag === 'B' && s.b._tag === 'No')
      return { ...s, b: { _tag: 'Waits', until: now.plus('30 seconds') } }
    if (e._tag === 'Late' && s.b._tag === 'Waits') {
      jobs.push({ _tag: 'DoB' })
      return { ...s, b: { _tag: 'Asked' } }
    }
    if (e._tag === 'DidA' && s.a === 'Asked') return { ...s, a: 'Yes' }
    if (e._tag === 'DidB' && s.b._tag === 'Asked') return { ...s, b: { _tag: 'Yes' } }
    return s
  },
  due: ({ b }) => (b._tag === 'Waits' ? [[b.until, { _tag: 'Late' }]] : []),
  ignores: ({ a, b }) => [
    ...(a === 'No' ? [] : (['A'] as const)),
    ...(a === 'Asked' ? [] : (['DidA'] as const)),
    ...(b._tag === 'No' ? [] : (['B'] as const)),
    ...(b._tag === 'Waits' ? [] : (['Late'] as const)),
    ...(b._tag === 'Asked' ? [] : (['DidB'] as const)),
  ],
  breaks: {
    AsksOnce: ({ from, jobs }) => from.a !== 'No' && Array.some(jobs, (job) => job._tag === 'DoA'),
  },
  ends: ({ a, b }) => a !== 'Asked' && b._tag === 'Yes',
  saved: {
    table: 'pairs',
    states: Array.flatMap(['No', 'Asked', 'Yes'], (a) => [
      { a, b: { _tag: 'No' } },
      { a, b: { _tag: 'Waits', until: 0 } },
      { a, b: { _tag: 'Asked' } },
      { a, b: { _tag: 'Yes' } },
    ]),
    jobs: [{ _tag: 'DoA' }, { _tag: 'DoB' }],
  },
})
const Pair = machine.kept(pair)

type Said = ReadonlyArray<ReadonlyArray<unknown>>
type Program = 'tells A' | 'tells B' | 'ticks'
interface Running {
  readonly program: Program
  /** What the tables and the world said to it, so that it can be brought back to where it was. */
  readonly said: ReadonlyArray<Said>
  readonly ended: boolean
  readonly died: boolean
}
interface World {
  /** What is in the tables, and the same as a file. */
  readonly kept: Said
  readonly file: Uint8Array
  readonly did: ReadonlyArray<string>
  /** With which key each was done. */
  readonly keys: ReadonlyArray<readonly [job: string, key: string]>
  readonly now: number
  readonly all: ReadonlyArray<Running>
}
const running = (program: Program): Running => ({ program, said: [], ended: false, died: false })
const contents = (db: DatabaseSync): Said =>
  Array.map(['pairs_rows', 'pairs_jobs', 'sqlite_sequence'], (table) =>
    db.prepare(`select * from ${table} order by 1`).all(),
  )

const at_time = (ms: number): Clock.Clock => {
  const nanos = BigInt(ms) * 1_000_000n
  return {
    currentTimeMillisUnsafe: () => ms,
    currentTimeMillis: Effect.succeed(ms),
    currentTimeNanosUnsafe: () => nanos,
    currentTimeNanos: Effect.succeed(nanos),
    monotonicTimeNanosUnsafe: () => nanos,
    monotonicTimeNanos: Effect.succeed(nanos),
    sleep: () => Effect.never,
  }
}
/** Says again what was said to it, then lets it do one thing more, and stops it there. */
const one_more = (w: World, one: Running) => {
  const db = new DatabaseSync(':memory:')
  db.deserialize(w.file)
  const did = [...w.did]
  const keys = [...w.keys]
  const said = [...one.said]
  const stopped = machine.Down.make({ cause: 'stopped' })
  let at = 0
  const next = <X>(act: Effect.Effect<Said, X>) =>
    Effect.gen(function* () {
      if (at === one.said.length) {
        const more = yield* act
        said.push(more)
      }
      const it = said[at++]
      return it === undefined || at > one.said.length + 1 ? yield* stopped : it
    })
  const work = (_: string, job: typeof Todo.Type, key: string) =>
    next(
      Effect.sync(() => {
        did.push(job._tag)
        keys.push([job._tag, key])
        return []
      }),
    ).pipe(Effect.as<typeof Told.Type>({ _tag: job._tag === 'DoA' ? 'DidA' : 'DidB' }))
  const program = Effect.gen(function* () {
    const { run } = yield* machine.Rows
    const stops = machine.Rows.of({ run: (table, all) => next(run(table, all)) })
    const does: Effect.Effect<
      unknown,
      machine.Down | machine.Missing | machine.Unknown | machine.Undone,
      machine.Rows
    > = {
      'tells A': Pair.send('x', { _tag: 'A' }),
      'tells B': Pair.send('x', { _tag: 'B' }),
      ticks: Pair.tick(work),
    }[one.program]
    yield* Effect.provideService(does, machine.Rows, stops)
    return true
  })
  const ended = Effect.runSync(
    program.pipe(
      Effect.catch((why) => (why === stopped ? Effect.succeed(false) : Effect.die(why))),
      Effect.provide(machine.sqlite(db)),
      Effect.provideService(Clock.Clock, at_time(w.now)),
    ),
  )
  const after = {
    kept: contents(db),
    file: db.serialize(),
    did,
    keys,
    running: { ...one, said, ended },
  }
  db.close()
  return after
}
const Row = Schema.is(Schema.Struct({ row: Schema.String }))
const Owed = Schema.is(Schema.Struct({ job: Schema.String }))
/** What is never so, not even for a moment. */
const never = ({ kept: [rows = [], jobs = []], keys }: Pick<World, 'kept' | 'keys'>) => {
  const owes = (job: typeof Todo.Type) =>
    Array.some(Array.filter(jobs, Owed), (one) => one.job.includes(job._tag))
  const again = Array.some(Array.filter(rows, Row), ({ row }) =>
    Option.exists(
      machine.read(pair, row),
      ({ a, b }) =>
        (a === 'Yes' && owes({ _tag: 'DoA' })) || (b._tag === 'Yes' && owes({ _tag: 'DoB' })),
    ),
  )
  if (again) return 'a job is still owed when its answer is saved'
  // A key is of one job, and a job has one key.
  const differ = Array.some(keys, ([job, key]) =>
    Array.some(keys, ([other, its]) => (job === other) !== (key === its)),
  )
  return differ ? 'a key is not the same each time, or is of two jobs' : undefined
}
const step = (w: World, one: Running): World => {
  const { running: after, ...rest } = one_more(w, one)
  const wrong = never(rest)
  if (wrong !== undefined) return refuse(wrong)
  return { ...w, ...rest, all: Array.map(w.all, (other) => (other === one ? after : other)) }
}

/** It comes by, with nobody in its way. */
const alone = (w: World, program: Program): World => {
  let one = running(program)
  let c: World = { ...w, all: [one] }
  while (!one.ended) {
    c = step(c, one)
    one = c.all[0] ?? one
  }
  return c
}

/** Everybody has gone. One more comes by, twice, a minute apart, with nobody in its way: is all as it was promised? */
const afterwards = (w: World): string | undefined => {
  let c = w
  for (let i = 0; i < 2; i++) c = alone({ ...c, now: c.now + 60_000 }, 'ticks')
  const db = new DatabaseSync(':memory:')
  db.deserialize(c.file)
  const { a, b } = Pair.look('x').pipe(Effect.provide(machine.sqlite(db)), Effect.runSync)
  const jobs = db.prepare('select * from pairs_jobs').all()
  db.close()
  const told = (program: Program) =>
    Array.some(w.all, (one) => one.ended && one.program === program)
  if (jobs.length > 0) return 'a job is never done'
  if ((told('tells A') && a === 'No') || (told('tells B') && b._tag === 'No'))
    return 'it said that it was saved, and it was not'
  if (b._tag === 'Waits') return 'its time came, and nobody noticed'
  if (a === 'Asked' || b._tag === 'Asked') return 'a job is lost'
  if (
    !Array.some(w.all, ({ program }) => program === 'ticks') &&
    Array.dedupe(c.did).length < c.did.length
  )
    return 'a job is owed twice'
  if (c.did.includes('DoA') !== (a === 'Yes') || c.did.includes('DoB') !== (b._tag === 'Yes'))
    return 'a job was done for what never happened'
  return undefined
}
/** Every order in which they can go on and die, after some have come by. */
const crowd = (programs: ReadonlyArray<Program>, before: ReadonlyArray<Program> = []) => {
  const db = new DatabaseSync(':memory:')
  Pair.create('x').pipe(Effect.provide(machine.sqlite(db)), Effect.runSync)
  const first = { kept: contents(db), file: db.serialize(), did: [], keys: [], now: 0, all: [] }
  const start = Array.reduce(before, first, alone)
  const all = explore<World>(
    [{ ...start, all: Array.map(programs, running) }],
    // @effect-diagnostics-next-line globalJson:off Only a name for it, of plain values.
    (w) => JSON.stringify({ ...w, file: 0 }).replace(/[0-9a-f]{32}/g, 'a key'),
    (w) => {
      const alive = Array.filter(w.all, (one) => !one.ended && !one.died)
      const wrong = alive.length === 0 ? afterwards(w) : undefined
      if (wrong !== undefined) return refuse(wrong)
      return [
        ...(w.now === 0 ? [['a minute', { ...w, now: 60_000 }] as const] : []),
        ...Array.flatMap(alive, (one) => {
          const dead = Array.map(w.all, (it) => (it === one ? { ...one, died: true } : it))
          const at = w.all.indexOf(one)
          return [
            [`${at} goes on`, step(w, one)] as const,
            [`${at} dies`, { ...w, all: dead }] as const,
          ]
        }),
      ]
    },
  )
  expect(all.length).toBeGreaterThan(20)
}
it('two tell it something, and either dies anywhere', () => crowd(['tells A', 'tells B']))
it('two tell it the same', () => crowd(['tells A', 'tells A']))
it('one tells it something while another does the jobs', () => crowd(['tells A', 'ticks']))
it('one does a job while another tells it something', () =>
  crowd(['tells B', 'ticks'], ['tells A']))
it('one tells it to wait while another does what has come', () => crowd(['tells B', 'ticks']))
it('two do the jobs', () => crowd(['tells A', 'ticks', 'ticks']))
it('two do what has come', () => crowd(['tells B', 'ticks', 'ticks']))
