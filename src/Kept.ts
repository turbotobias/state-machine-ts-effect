/** A machine that is saved: any number of programs share it, and any of them may die at any moment. */
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import { next } from './Live.ts'
import type { SavedMachine, Tagged } from './Machine.ts'
import { Down, kept as rows_of, table_of } from './Rows.ts'
import { type_of } from './Shape.ts'

/** There is no row by that id. */
export class Missing extends Schema.TaggedError<Missing, { readonly brand: unique symbol }>()(
  'Missing',
  { id: Schema.String },
) {}
/** That is nothing that this machine can be, or can owe. */
export class Unknown extends Schema.TaggedError<Unknown, { readonly brand: unique symbol }>()(
  'Unknown',
  { text: Schema.String },
) {}
const Left = Schema.Struct({ id: Schema.String, what: Schema.String, why: Schema.Defect() })
/** What is still to do, and why. Each comes again in a minute. */
export class Undone extends Schema.TaggedError<Undone, { readonly brand: unique symbol }>()(
  'Undone',
  { left: Schema.Array(Left) },
) {}

const MINUTE = Duration.toMillis(Duration.minutes(1))
const TRIES = 20

/** How a state is kept: as JSON. */
export const write = <S>({ state }: { readonly state: Schema.Codec<S, unknown> }, s: S): string =>
  type_of('a state', state).write(s)
/** What was kept, when it is a state of this machine and nothing else. */
export const read = <S>(
  { state }: { readonly state: Schema.Codec<S, unknown> },
  text: string,
): Option.Option<S> => type_of('a state', state).read(text)

/** Every one of a machine that is saved, by its id. */
export const kept = <S, E extends Tagged, J, L extends string>(m: SavedMachine<S, E, J, L>) => {
  const [state, job] = [type_of('a state', m.state), type_of('a job', m.job)]
  const table = table_of(m.saved.table)
  const saved = rows_of(table)
  // Its proof found every state that it can come to in `saved`, so what is of no such kind can not be.
  const past = Array.map(m.saved.states, (one) =>
    // @effect-diagnostics-next-line globalJson:off It is plain JSON already.
    Option.map(state.read(JSON.stringify(one)), state.kind),
  )
  const kinds = new Set(Array.getSomes(past))
  const known = (s: S) => kinds.has(state.kind(s))
  const due_of = (due: number | undefined) => Option.fromUndefinedOr(due)

  const opened = <A>(one: Option.Option<A>, text: string) =>
    one.pipe(
      Effect.fromOption,
      Effect.mapError(() => Unknown.make({ text })),
    )
  const open = (text: string) => opened(Option.filter(state.read(text), known), text)

  /** Reads, moves and saves, again from the start when somebody else was first. `did` is the job that this is the answer of. */
  const turn = Effect.fn('machine.turn')(function* (
    id: string,
    told: ReadonlyArray<E>,
    did = Option.none<number>(),
  ) {
    yield* Effect.annotateCurrentSpan({ table })
    const { read, save } = yield* saved
    for (let one = 0; one < TRIES; one++) {
      const row = yield* read(id)
      if (Option.isNone(row)) return yield* Missing.make({ id })
      const from = yield* open(row.value.row)
      const now = yield* Clock.currentTimeMillis
      const to = next(m, from, now, ...told)
      const text = state.write(to.state)
      // What was not proved does not happen: it stops here, before anything is kept.
      if (!known(to.state)) return yield* Unknown.make({ text })
      const same = text === row.value.row && to.jobs.length === 0
      if (same && Option.isNone(did)) return to.state
      const was = Option.some(row.value.revision)
      const jobs = Array.map(to.jobs, job.write)
      if (yield* save(id, was, text, due_of(to.due), jobs, did)) return to.state
    }
    return yield* Down.make({ cause: `${TRIES} others were first` })
  })
  /** What it is now, after everything whose time has come. */
  const look = (id: string) => turn(id, [])
  /** Tells it something, after everything whose time has come. Gives what it is then. */
  const send = (id: string, e: E) => turn(id, [e])

  return {
    /** A new one, saved. Says whether there was none by that id. */
    create: (id: string) =>
      Effect.flatMap(saved, ({ save }) =>
        save(
          id,
          Option.none(),
          state.write(m.start),
          due_of(next(m, m.start, 0).due),
          [],
          Option.none(),
        ),
      ),
    send,
    look,
    /**
     * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
     * that comes of it, if any does. That it is done is saved with that event, or not at all. When it fails, or takes more
     * than a minute, it is done again with the same `key`, which no other job has: give that to whoever does it. What can
     * not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose job
     * should not wait for that.
     */
    tick: Effect.fn('machine.tick')(function* <X, R>(
      work: (id: string, job: J, key: string) => Effect.Effect<E | void, X, R>,
    ) {
      const { late, take, done } = yield* saved
      const left: Array<Undone['left'][number]> = []
      /** What fails is told at the end, and comes again. Only when nothing can be reached does it all stop. */
      const told = (id: string, what: string) =>
        Effect.catch((why: unknown) =>
          Schema.is(Down)(why)
            ? Effect.fail(why)
            : Effect.sync(() => void left.push({ id, what, why })),
        )
      const come = yield* Clock.currentTimeMillis
      for (;;) {
        const row = yield* late(come, come + MINUTE)
        if (Option.isNone(row)) break
        const { id } = row.value
        yield* look(id).pipe(told(id, 'its time has come'))
      }
      for (;;) {
        const now = yield* Clock.currentTimeMillis
        const owed = yield* take(now, now + MINUTE)
        if (Option.isNone(owed)) break
        const { n, key, id, job: text } = owed.value
        yield* Effect.gen(function* () {
          const what = yield* opened(job.read(text), text)
          const e = yield* work(id, what, key)
          yield* e === undefined ? done(n) : turn(id, [e], Option.some(n))
        }).pipe(told(id, text))
      }
      if (left.length > 0) return yield* Undone.make({ left })
    }),
  }
}
/** One that is saved. */
export type Kept<S, E extends Tagged, J> = ReturnType<typeof kept<S, E, J, string>>
