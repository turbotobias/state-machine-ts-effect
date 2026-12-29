/** What a machine that was proved can do: run here, or be saved and run anywhere. */
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

import { at as due_at, come_to, first_due, number_of, Wrong } from './Machine.ts'
import type { Machine, Tagged } from './Machine.ts'
import { proof_of } from './Prove.ts'
import { Down, kept } from './Rows.ts'
import type { Rows } from './Rows.ts'

/** There is no row by that id. */
export class Missing extends Schema.TaggedError<Missing, { readonly brand: unique symbol }>()(
  'Missing',
  {
    id: Schema.String,
  },
) {}
/** That is nothing that this machine can be, or can owe. */
export class Unknown extends Schema.TaggedError<Unknown, { readonly brand: unique symbol }>()(
  'Unknown',
  {
    text: Schema.String,
  },
) {}
/** What is still to do, and why. Each comes again in a minute. */
export class Undone extends Schema.TaggedError<Undone, { readonly brand: unique symbol }>()(
  'Undone',
  {
    left: Schema.Array(
      Schema.Struct({ id: Schema.String, what: Schema.String, why: Schema.Defect() }),
    ),
  },
) {}

const MINUTE = Duration.toMillis(Duration.minutes(1))
const TRIES = 20

const PROVED: unique symbol = Symbol('proved')
/** What a machine that was proved can do. `prove` alone makes it. */
export type Proved<S, E extends Tagged, J> = ReturnType<typeof proved<S, E, J, string>>
/** One that runs. Only its events change it. */
export type Held<S, E extends Tagged, J> = ReturnType<Proved<S, E, J>['hold']>

/** Tries every event in every state it can come to. Do it once, where the program starts, and in a test. */
export const prove = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) =>
  Effect.try({
    try: () => proved(m),
    catch: (cause) =>
      Schema.is(Wrong)(cause) ? cause : Wrong.make({ message: `it throws ${String(cause)}` }),
  })

const proved = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
  const { state, job, table, kinds, moves } = proof_of(m)
  const due = (at: S) => Option.map(first_due(m, at), ([time]) => number_of(time))

  /** The one place where a machine moves. What was not proved does not happen: it stops here, before anything is kept. */
  const run = (from: S, e: Option.Option<E>, now: number) => {
    const jobs: Array<J> = []
    const plus = (time: Duration.Input) => due_at(now + Duration.toMillis(time))
    const tell = (s: S, one: E) => {
      const to = m.on(s, one, { plus }, jobs)
      if (kinds.has(state.kind(to))) return to
      throw Unknown.make({ text: state.write(to) })
    }
    const now_at = come_to(m, from, now, tell)
    const at = Option.isSome(e) ? tell(now_at, e.value) : now_at
    return { at, jobs }
  }
  const hold = (from: S) => {
    let at = from
    const hear = (e: Option.Option<E>) =>
      Effect.map(Clock.currentTimeMillis, (now): ReadonlyArray<J> => {
        const to = run(at, e, now)
        at = to.at
        return to.jobs
      })
    return {
      get state(): S {
        return at
      },
      /** When to call `wake`, in ms since 1970. */
      get due(): Option.Option<number> {
        return due(at)
      },
      /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
      hear: (e: E) => hear(Option.some(e)),
      /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
      wake: hear(Option.none()),
    }
  }
  const open = (text: string) =>
    state.read(text).pipe(
      Option.filter((at) => kinds.has(state.kind(at))),
      Effect.fromOption,
      Effect.mapError(() => Unknown.make({ text })),
    )

  const saved =
    table === undefined
      ? Effect.die(Wrong.make({ message: 'it has no `saved`, so it was not proved for that' }))
      : kept(table)
  const next = (at: S, jobs: ReadonlyArray<J>) => ({
    text: state.write(at),
    due: due(at),
    jobs: Array.map(jobs, job.write),
  })
  /** Reads, moves and saves, again from the start when somebody else was first. */
  const turn = Effect.fn('nononono.turn')(function* (id: string, e: Option.Option<E>) {
    yield* Effect.annotateCurrentSpan({ table })
    const { read, save } = yield* saved
    for (let one = 0; one < TRIES; one++) {
      const row = yield* read(id)
      if (Option.isNone(row)) return yield* Missing.make({ id })
      const from = yield* open(row.value.row)
      const now = yield* Clock.currentTimeMillis
      const { at, jobs } = run(from, e, now)
      const to = next(at, jobs)
      if (to.text === row.value.row && jobs.length === 0) return at
      if (yield* save(id, Option.some(row.value.revision), to)) return at
    }
    return yield* Down.make({ cause: `${TRIES} others were first` })
  })
  /** What it is now, after everything whose time has come. */
  const look = (id: string) => turn(id, Option.none())
  /** Tells it something, after everything whose time has come. Gives what it is then. */
  const send = (id: string, e: E) => turn(id, Option.some(e))

  return {
    [PROVED]: true,
    /**
     * Every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`. Keep it
     * in the test, one on each line, so that a change to one is seen.
     */
    moves,
    hold: () => hold(m.start),
    text: (held: { readonly state: S }) => state.write(held.state),
    /** One that was kept as text, when it is something this machine can be. */
    open: (text: string) => Effect.map(open(text), hold),
    /** A new one, saved. Says whether there was none by that id. */
    create: (id: string) =>
      Effect.flatMap(saved, ({ save }) => save(id, Option.none(), next(m.start, []))),
    send,
    look,
    /**
     * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
     * that comes of it, if any does. When it fails, nobody knows, and it is done again: so give its id to whoever does it.
     * What can not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose
     * job should not wait for that.
     */
    tick: Effect.fn('nononono.tick')(function* <X, R>(
      work: (id: string, job: J) => Effect.Effect<E | void, X, R>,
    ) {
      const { late, take, done } = yield* saved
      const left: Array<Undone['left'][number]> = []
      /** What fails is told at the end, and comes again. Only when nothing can be reached does it all stop. */
      const goes = Effect.fnUntraced(function* <F>(
        id: string,
        what: string,
        does: Effect.Effect<unknown, F, R | Rows>,
      ) {
        const did = yield* Effect.result(does)
        if (Result.isSuccess(did)) return true
        if (Schema.is(Down)(did.failure)) return yield* did.failure
        left.push({ id, what, why: did.failure })
        return false
      })
      const come = yield* Clock.currentTimeMillis
      for (;;) {
        const row = yield* late(come, come + MINUTE)
        if (Option.isNone(row)) break
        yield* goes(row.value.id, 'its time has come', look(row.value.id))
      }
      for (;;) {
        const now = yield* Clock.currentTimeMillis
        const owed = yield* take(now, now + MINUTE)
        if (Option.isNone(owed)) break
        const { n, id, job: text } = owed.value
        const doing = Effect.gen(function* () {
          const what = job.read(text)
          if (Option.isNone(what)) return yield* Unknown.make({ text })
          const e = yield* work(id, what.value)
          if (e !== undefined) yield* send(id, e)
        })
        if (yield* goes(id, text, doing)) yield* done(n)
      }
      if (left.length > 0) return yield* Undone.make({ left })
    }),
  }
}
