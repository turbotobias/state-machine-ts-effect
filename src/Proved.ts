/** What a machine that was proved can do: run here, or be saved and run anywhere. */
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'

import { at as due_at, first_due, number_of } from './Machine.ts'
import type { Machine } from './Machine.ts'
import { proof_of } from './Prove.ts'
import type { Proof } from './Prove.ts'
import { Down, Missing, Rows, Undone, Unknown } from './Rows.ts'
import { kind, shape_of, text_of, words, Wrong } from './Shape.ts'
import type { Shape, Text } from './Shape.ts'

const MINUTE = Duration.toMillis(Duration.minutes(1))
const TRIES = 20
const is_wrong = Schema.is(Wrong)
const is_down = Schema.is(Down)

/** What was not proved does not happen: it stops here, before anything is kept. */
export class Unproved extends Schema.TaggedError<Unproved, { readonly brand: unique symbol }>()(
  'Unproved',
  {
    state: Schema.String,
  },
) {}
/** It has no `saved`, so it is not proved for that: the next version has to open what this one writes. */
export class NotSaved extends Schema.TaggedError<NotSaved, { readonly brand: unique symbol }>()(
  'NotSaved',
  {},
) {}

/** One that runs. Only its events change it. */
export class Held<S, E, J> {
  #at: S
  readonly #run: (at: S, e: Option.Option<E>, now: number) => readonly [S, ReadonlyArray<J>]
  readonly #due: (at: S) => Option.Option<number>
  constructor(
    at: S,
    run: (at: S, e: Option.Option<E>, now: number) => readonly [S, ReadonlyArray<J>],
    due: (at: S) => Option.Option<number>,
  ) {
    this.#at = at
    this.#run = run
    this.#due = due
  }
  get state(): S {
    return this.#at
  }
  /** When to call `wake`, in ms since 1970. */
  get due(): Option.Option<number> {
    return this.#due(this.#at)
  }
  /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
  hear(e: E): Effect.Effect<ReadonlyArray<J>> {
    return this.#turn(Option.some(e))
  }
  /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
  get wake(): Effect.Effect<ReadonlyArray<J>> {
    return this.#turn(Option.none())
  }
  #turn(e: Option.Option<E>) {
    return Effect.map(Clock.currentTimeMillis, (now) => {
      const [at, jobs] = this.#run(this.#at, e, now)
      this.#at = at
      return jobs
    })
  }
}

/** A machine that was proved, and only that one runs. `prove` alone makes it. */
export class Proved<S, E extends { readonly _tag: string }, J> {
  /**
   * Every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`. Keep it in
   * the test, one on each line, so that a change to one is seen.
   */
  readonly moves: string
  readonly #m: Machine<S, E, J, string>
  readonly #kinds: ReadonlySet<string>
  readonly #shape: Shape
  readonly #state: Text<S>
  readonly #job: Text<J>

  private constructor(m: Machine<S, E, J, string>, proof: Proof) {
    this.moves = proof.moves
    this.#m = m
    this.#kinds = proof.kinds
    this.#shape = shape_of('a state', m.state)
    this.#state = text_of(m.state)
    this.#job = text_of(m.job)
  }
  static prove<S, E extends { readonly _tag: string }, J, L extends string>(
    m: Machine<S, E, J, L>,
  ): Effect.Effect<Proved<S, E, J>, Wrong> {
    return Effect.try({
      try: () => new Proved(m, proof_of(m)),
      catch: (cause) =>
        is_wrong(cause) ? cause : Wrong.make({ why: `it throws ${String(cause)}` }),
    })
  }

  hold(): Held<S, E, J> {
    return new Held(this.#m.start, this.#run, this.#due)
  }
  readonly #due = (at: S) => Option.map(first_due(this.#m, at), ([due]) => number_of(due))
  /** The one place where a machine moves. */
  readonly #run = (from: S, e: Option.Option<E>, now: number): readonly [S, ReadonlyArray<J>] => {
    const jobs: Array<J> = []
    const step = (s: S, one: E) => {
      const to = this.#m.on(s, one, { plus: (time) => due_at(now + Duration.toMillis(time)) }, jobs)
      if (this.#known(to)) return to
      throw Unproved.make({ state: this.#state.write(to) })
    }
    let at = from
    for (;;) {
      const late = Option.filter(first_due(this.#m, at), ([due]) => number_of(due) <= now)
      if (Option.isNone(late))
        return [Option.match(e, { onNone: () => at, onSome: (one) => step(at, one) }), jobs]
      at = step(at, late.value[1])
    }
  }
  #known(s: S): boolean {
    return this.#kinds.has(kind(words(this.#shape, s)))
  }

  /** One that was saved as text, when it is something this machine can be. */
  open(text: string): Effect.Effect<Held<S, E, J>, Unknown> {
    return Effect.map(this.#open(text), (at) => new Held(at, this.#run, this.#due))
  }
  #open(text: string): Effect.Effect<S, Unknown> {
    return this.#state.read(text).pipe(
      Option.filter((at) => this.#known(at)),
      Effect.fromOption,
      Effect.mapError(() => Unknown.make({ text })),
    )
  }
  text(held: Held<S, E, J>): string {
    return this.#state.write(held.state)
  }

  /** Where it is saved. One that has no `saved` is not proved for that: the next version has to open what this one writes. */
  get #table(): Effect.Effect<string> {
    return this.#m.saved === undefined
      ? Effect.die(NotSaved.make({}))
      : Effect.succeed(this.#m.saved.table)
  }
  /** A new one. Says whether there was none by that id. */
  readonly create = Effect.fn('nononono.create')({ self: this }, function* (id: string) {
    const at = this.#m.start
    const [rows, table] = [yield* Rows, yield* this.#table]
    const next = { text: this.#state.write(at), due: this.#due(at), jobs: [] }
    return yield* rows.save(table, id, Option.none(), next)
  })
  /** Tells it something, after everything whose time has come. Gives what it is then. */
  send(id: string, e: E): Effect.Effect<S, Down | Missing | Unknown, Rows> {
    return this.#turn(id, Option.some(e))
  }
  /** What it is now, after everything whose time has come. */
  look(id: string): Effect.Effect<S, Down | Missing | Unknown, Rows> {
    return this.#turn(id, Option.none())
  }
  /** Reads, moves and saves, again from the start when somebody else was first. */
  readonly #turn = Effect.fn('nononono.turn')(
    { self: this },
    function* (id: string, e: Option.Option<E>) {
      const [rows, table] = [yield* Rows, yield* this.#table]
      yield* Effect.annotateCurrentSpan({ table })
      for (let one = 0; one < TRIES; one++) {
        const row = yield* rows.read(table, id)
        if (Option.isNone(row)) return yield* Missing.make({ id })
        const from = yield* this.#open(row.value.text)
        const now = yield* Clock.currentTimeMillis
        const [at, jobs] = this.#run(from, e, now)
        const text = this.#state.write(at)
        if (text === row.value.text && jobs.length === 0) return at
        const next = { text, due: this.#due(at), jobs: Array.map(jobs, this.#job.write) }
        if (yield* rows.save(table, id, Option.some(row.value.revision), next)) return at
      }
      return yield* Down.make({ table, cause: `${TRIES} others were first` })
    },
  )
  /**
   * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
   * that comes of it, if any does. When it fails, nobody knows, and it is done again: so give its id to whoever does it.
   * What can not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose
   * job should not wait for that.
   */
  tick<X, R>(
    work: (id: string, job: J) => Effect.Effect<E | void, X, R>,
  ): Effect.Effect<void, Down | Undone, Rows | R> {
    return Effect.gen({ self: this }, function* () {
      const [rows, table] = [yield* Rows, yield* this.#table]
      const left: Array<Undone['left'][number]> = []
      const come = yield* Clock.currentTimeMillis
      for (const id of yield* rows.late(table, come))
        yield* this.look(id).pipe(
          Effect.catchTags({
            Missing: () => Effect.void,
            Unknown: (why) => Effect.sync(() => left.push({ id, what: why.text, why })),
          }),
        )
      for (;;) {
        const now = yield* Clock.currentTimeMillis
        const owed = yield* rows.take(table, now, now + MINUTE)
        if (Option.isNone(owed)) break
        const { n, id, job: what } = owed.value
        const done = yield* Effect.result(this.#do(id, what, work))
        if (Result.isSuccess(done)) yield* rows.done(table, n)
        else if (is_down(done.failure)) return yield* done.failure
        else left.push({ id, what, why: done.failure })
      }
      if (left.length > 0) return yield* Undone.make({ left })
    }).pipe(Effect.withSpan('nononono.tick'))
  }
  #do<X, R>(id: string, what: string, work: (id: string, job: J) => Effect.Effect<E | void, X, R>) {
    return Effect.gen({ self: this }, function* () {
      const job = this.#job.read(what)
      if (Option.isNone(job)) return yield* Unknown.make({ text: what })
      const e = yield* work(id, job.value)
      if (e !== undefined) yield* this.send(id, e)
    })
  }
}
