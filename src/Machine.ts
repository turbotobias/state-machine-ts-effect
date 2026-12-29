/** No unintended state: a machine is its types and a few functions, and only one that is proved can run. */
import * as Array from 'effect/Array'
import type * as Duration from 'effect/Duration'
import * as Effect from 'effect/Effect'
import type * as Newtype from 'effect/Newtype'
import * as Number from 'effect/Number'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Predicate from 'effect/Predicate'
import * as Schema from 'effect/Schema'

/**
 * `E` is what can happen, `J` what is to be done about it, `L` the names of the laws. None of it can read a clock, a file
 * or an id: the proof takes all of that away.
 */
export interface Machine<S, E extends { readonly _tag: string }, J, L extends string> {
  readonly state: Schema.Codec<S, unknown>
  readonly event: Schema.Codec<E, unknown>
  readonly job: Schema.Codec<J, unknown>
  readonly start: S
  /** What it is after `e`. What is to be done goes into `jobs`, in order. */
  readonly on: (s: S, e: E, now: Now, jobs: Array<J>) => S
  /** Every event that can change nothing here, whatever it holds. One too many or too few is refused. */
  readonly ignores: (s: S) => ReadonlyArray<E['_tag']>
  /** The laws, each by what breaks it. */
  readonly breaks: Readonly<Record<L, (move: Move<S, E, J>) => boolean>>
  /** The times it waits for, and the event that comes at each. */
  readonly due?: (s: S) => ReadonlyArray<readonly [Due, E]>
  /** Whether it may stay like this for good. */
  readonly ends?: (s: S) => boolean
  readonly saved?: Saved
}
export interface Move<S, E, J> {
  readonly from: S
  readonly e: E
  readonly to: S
  readonly jobs: ReadonlyArray<J>
}
/**
 * What outlives the program: the name of its tables, and one of every kind of state and of job that was ever written
 * there. All of them have to open, now and later: only add to these.
 */
export interface Saved {
  readonly table: string
  readonly states: ReadonlyArray<Schema.Json>
  readonly jobs: ReadonlyArray<Schema.Json>
}
type Types<S, E extends { readonly _tag: string }, J> = Pick<
  Machine<S, E, J, never>,
  'state' | 'event' | 'job'
>
/** First what it can be and what it is told, so that the rest is held to it: `machine({ state, event, job })({ start, on, … })`. */
export const machine =
  <S, E extends { readonly _tag: string }, J>(types: Types<S, E, J>) =>
  <L extends string>(
    rest: Omit<Machine<S, E, J, L>, keyof Types<S, E, J>>,
  ): Machine<S, E, J, L> => ({ ...types, ...rest })

/** Says which one. In a machine it is the same as another, or not: `===`. */
export interface Id extends Newtype.Newtype<'nononono/Id', string> {}
/** Says which came first. In a machine it is newer than another, or not: `newer`. */
export interface Turn extends Newtype.Newtype<'nononono/Turn', number> {}
/** A time it waits for. A machine keeps it and hands it on. */
export interface Due extends Newtype.Newtype<'nononono/Due', number> {}

/** What the proof puts in the place of these. Whoever looks into one is refused. */
export class Sealed {
  readonly #held: string | number
  constructor(held: string | number) {
    this.#held = held
  }
  [Symbol.toPrimitive](): never {
    throw Looked.make({ at: 'what an id, a turn or a time holds' })
  }
  static readonly open = (held: unknown): unknown => (held instanceof Sealed ? held.#held : held)
}
export class Looked extends Schema.TaggedError<Looked, { readonly brand: unique symbol }>()(
  'Looked',
  {
    at: Schema.String,
  },
) {
  override get message() {
    return `it looks at ${this.at}, and only what it is told may count`
  }
}

const whole = (held: unknown): held is number => globalThis.Number.isSafeInteger(held)
const is_id = (held: unknown): held is Id => Predicate.isString(held) || held instanceof Sealed
const is_turn = (held: unknown): held is Turn => whole(held) || held instanceof Sealed
const is_due = (held: unknown): held is Due => whole(held) || held instanceof Sealed
export const Id = Schema.declare(is_id, { identifier: 'nononono/Id' })
export const Turn = Schema.declare(is_turn, { identifier: 'nononono/Turn' })
export const Due = Schema.declare(is_due, { identifier: 'nononono/Due' })

export class NotThat extends Schema.TaggedError<NotThat, { readonly brand: unique symbol }>()(
  'NotThat',
  {
    held: Schema.Defect(),
  },
) {}
export const typed = <A>(is: (held: unknown) => held is A, held: unknown): A => {
  if (is(held)) return held
  throw NotThat.make({ held })
}
export const number_of = (held: Turn | Due): number => typed(whole, Sealed.open(held))

export const id = (text: string): Id => typed(is_id, text)
/** Only at the edges: a machine can not run an Effect. */
export const text = (held: Id): Effect.Effect<string> =>
  Effect.sync(() => typed(Predicate.isString, Sealed.open(held)))

export const turn = (n: number): Turn => typed(is_turn, n)
export const newer = (a: Turn, b: Turn): boolean => number_of(a) > number_of(b)
export const number = (held: Turn): Effect.Effect<number> => Effect.sync(() => number_of(held))

/** `ms` since 1970. */
export const at = (ms: number): Due => typed(is_due, ms)
export const later = (a: Due, b: Due): Due => (number_of(a) < number_of(b) ? b : a)
export interface Now {
  readonly plus: (time: Duration.Input) => Due
}

/** What comes first of all that it waits for. */
export const first_due = <S, E extends { readonly _tag: string }, J, L extends string>(
  m: Machine<S, E, J, L>,
  s: S,
): Option.Option<readonly [Due, E]> =>
  Array.head(
    Array.sort(
      m.due?.(s) ?? [],
      Order.mapInput(Number.Order, ([due]: readonly [Due, E]) => number_of(due)),
    ),
  )
