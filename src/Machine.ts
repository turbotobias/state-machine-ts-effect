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

export interface Tagged {
  readonly _tag: string
}
/**
 * `E` is what can happen, `J` what is to be done about it, `L` the names of the laws. None of it can read a clock, a file
 * or an id: the proof takes all of that away.
 */
export interface Machine<S, E extends Tagged, J, L extends string> extends Types<S, E, J> {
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
  /**
   * What outlives the program: the name of its tables, and one of every kind of state and of job that was ever written
   * there. All of them have to open, now and later: only add to these.
   */
  readonly saved?: {
    readonly table: string
    readonly states: ReadonlyArray<Schema.Json>
    readonly jobs: ReadonlyArray<Schema.Json>
  }
}
export interface Types<S, E, J> {
  readonly state: Schema.Codec<S, unknown>
  readonly event: Schema.Codec<E, unknown>
  readonly job: Schema.Codec<J, unknown>
}
export interface Move<S, E, J> {
  readonly from: S
  readonly e: E
  readonly to: S
  readonly jobs: ReadonlyArray<J>
}
export interface Now {
  readonly plus: (time: Duration.Input) => Due
}
/** First what it can be and what it is told, so that the rest is held to it: `machine({ state, event, job })({ start, on, … })`. */
export const machine =
  <S, E extends Tagged, J>(types: Types<S, E, J>) =>
  <L extends string>(
    rest: Omit<Machine<S, E, J, L>, keyof Types<S, E, J>>,
  ): Machine<S, E, J, L> => ({
    ...types,
    ...rest,
  })

/** What is wrong with it, and the shortest way there. */
export class Wrong extends Schema.TaggedError<Wrong, { readonly brand: unique symbol }>()('Wrong', {
  message: Schema.String,
}) {}
export const refuse = (message: string): never => {
  throw Wrong.make({ message })
}
export const looks_at = (what: string) =>
  refuse(`it looks at ${what}, and only what it is told may count`)

/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is refused. */
export class Sealed {
  readonly #held: unknown
  constructor(held: unknown) {
    this.#held = held
  }
  [Symbol.toPrimitive]() {
    return looks_at('what an id, a turn or a time holds')
  }
  static readonly open = (held: unknown): unknown => (held instanceof Sealed ? held.#held : held)
}
const opaque = <A>(identifier: string, is: (held: unknown) => boolean) =>
  Schema.declare((held): held is A => held instanceof Sealed || is(held), { identifier })
const whole = (held: unknown): held is number => globalThis.Number.isSafeInteger(held)
export const typed = <A>(is: (held: unknown) => held is A, held: unknown): A =>
  is(held) ? held : refuse(`${String(held)} is not of the type that it has to be`)

/** Says which one. In a machine it is the same as another, or not: `===`. */
export interface Id extends Newtype.Newtype<'nononono/Id', string> {}
export const Id = opaque<Id>('nononono/Id', Predicate.isString)
export const id = (text: string): Id => typed(Schema.is(Id), text)
/** Only at the edges: a machine can not run an Effect. */
export const text = (held: Id): Effect.Effect<string> =>
  Effect.sync(() => typed(Predicate.isString, Sealed.open(held)))

/** Says which came first. In a machine it is newer than another, or not: `newer`. */
export interface Turn extends Newtype.Newtype<'nononono/Turn', number> {}
export const Turn = opaque<Turn>('nononono/Turn', whole)
export const turn = (n: number): Turn => typed(Schema.is(Turn), n)
export const number_of = (held: Turn | Due): number => typed(whole, Sealed.open(held))
export const newer = (a: Turn, b: Turn): boolean => number_of(a) > number_of(b)
export const number = (held: Turn): Effect.Effect<number> => Effect.sync(() => number_of(held))

/** A time it waits for. A machine keeps it and hands it on. */
export interface Due extends Newtype.Newtype<'nononono/Due', number> {}
export const Due = opaque<Due>('nononono/Due', whole)
/** `ms` since 1970. */
export const at = (ms: number): Due => typed(Schema.is(Due), ms)
export const later = (a: Due, b: Due): Due => (number_of(a) < number_of(b) ? b : a)

const by_time = Order.mapInput(Number.Order, ([due]: readonly [Due, unknown]) => number_of(due))
/** What comes first of all that it waits for. */
export const first_due = <S, E extends Tagged, J>(m: Machine<S, E, J, string>, s: S) =>
  Array.head(Array.sort(m.due?.(s) ?? [], by_time))
/** What it is when everything that has come by `now` was told, one after the other. */
export const come_to = <S, E extends Tagged, J>(
  m: Machine<S, E, J, string>,
  from: S,
  now: number,
  tell: (s: S, e: E) => S,
): S => {
  const next = Option.filter(first_due(m, from), ([time]) => number_of(time) <= now)
  return Option.isNone(next) ? from : come_to(m, tell(from, next.value[1]), now, tell)
}
