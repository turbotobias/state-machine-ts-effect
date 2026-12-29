/**
 * A machine at work, with nothing of Effect in it: `next` for one step, `live` for one that runs by itself. A page that can
 * not carry Effect loads this file alone.
 */
import type * as Newtype from 'effect/Newtype'

/** Says which one. In a machine it is the same as another, or not: `===`. */
export interface Id extends Newtype.Newtype<'state-machine/Id', string> {}
/** Says which came first. In a machine it is newer than another, or not: `newer`. */
export interface Turn extends Newtype.Newtype<'state-machine/Turn', number> {}
/** A time it waits for. A machine keeps it and hands it on. */
export interface Due extends Newtype.Newtype<'state-machine/Due', number> {}

/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is told of. */
export class Sealed {
  readonly #held: unknown
  readonly #looked: () => never
  constructor(held: unknown, looked: () => never) {
    this.#held = held
    this.#looked = looked
  }
  [Symbol.toPrimitive]() {
    return this.#looked()
  }
  static readonly open = (held: unknown): unknown => (held instanceof Sealed ? held.#held : held)
}
const whole = (held: unknown): held is number => Number.isSafeInteger(held)
export const is_id = (held: unknown): held is Id =>
  held instanceof Sealed || typeof held === 'string'
export const is_turn = (held: unknown): held is Turn => held instanceof Sealed || whole(held)
export const is_due = (held: unknown): held is Due => held instanceof Sealed || whole(held)
export const typed = <A>(is: (held: unknown) => held is A, held: unknown): A => {
  if (is(held)) return held
  throw new TypeError(`${String(held)} is not of the type that it has to be`)
}
/** Not for a machine. */
export const number_of = (held: Turn | Due): number => typed(whole, Sealed.open(held))

export const id = (text: string): Id => typed(is_id, text)
export const turn = (n: number): Turn => typed(is_turn, n)
/** `ms` since 1970. */
export const at = (ms: number): Due => typed(is_due, ms)
/** Only at the edges: a machine that asks is refused. */
// oxlint-disable-next-line typescript/no-base-to-string -- An id is a text, or refuses to be read in the proof.
export const text = (held: Id): string => String(held)
/** Only at the edges. Of a time it is the ms since 1970. */
export const number = (held: Turn | Due): number => Number(held)
export const newer = (a: Turn, b: Turn): boolean => number_of(a) > number_of(b)
export const later = (a: Due, b: Due): Due => (number_of(a) < number_of(b) ? b : a)

const UNITS = { milli: 1, second: 1_000, minute: 60_000, hour: 3_600_000, day: 86_400_000 }
type Unit = keyof typeof UNITS
/** A number is ms. */
export type Time = number | `${number} ${Unit | `${Unit}s`}`
export const ms_of = (time: Time): number => {
  if (typeof time === 'number') return time
  const [many, unit] = time.split(' ')
  const found = Object.entries(UNITS).find(([name]) => name === unit || `${name}s` === unit)
  return Number(many) * (found?.[1] ?? Number.NaN)
}
export interface Now {
  readonly plus: (time: Time) => Due
}

/** Proves it, where that is still to be done. */
export const SURE: unique symbol = Symbol('sure')
/** The part of a machine that runs. */
export interface Runs<S, E, J> {
  readonly start: S
  /** What it is after `e`. What is to be done goes into `jobs`, in order. */
  readonly on: (s: S, e: E, now: Now, jobs: Array<J>) => S
  /** The times it waits for, and the event that comes at each. */
  readonly due?: (s: S) => ReadonlyArray<readonly [Due, E]>
  readonly [SURE]?: () => void
}
/** What comes first of all that it waits for. */
export const first_due = <S, E, J>(m: Runs<S, E, J>, s: S) => {
  let first: readonly [Due, E] | undefined
  for (const one of m.due?.(s) ?? [])
    if (first === undefined || number_of(one[0]) < number_of(first[0])) first = one
  return first
}
/** What it is when everything that has come by `now` was told, one after the other. */
export const come_to = <S, E, J>(
  m: Runs<S, E, J>,
  from: S,
  now: number,
  tell: (s: S, e: E) => S,
): S => {
  let s = from
  for (;;) {
    const first = first_due(m, s)
    if (first === undefined || number_of(first[0]) > now) return s
    s = tell(s, first[1])
  }
}

/**
 * One step, for whoever keeps it himself: all whose time has come by `now` (ms since 1970), in order, and then what it is
 * `told`. Gives the jobs to do, and when to call it again.
 */
export const next = <S, E, J>(
  m: Runs<S, E, J>,
  from: S,
  now: number,
  ...told: ReadonlyArray<E>
) => {
  m[SURE]?.()
  const jobs: Array<J> = []
  const plus = (time: Time) => at(now + ms_of(time))
  const tell = (s: S, e: E) => {
    const own: Array<J> = []
    const to = m.on(s, e, { plus }, own)
    jobs.push(...own)
    return to
  }
  const state = told.reduce(tell, come_to(m, from, now, tell))
  const first = first_due(m, state)
  return { state, jobs: jobs as ReadonlyArray<J>, due: first && number_of(first[0]) }
}

/** Where the time comes from. `wait` runs that once, after so many ms, and gives what stops it. */
export interface Hands {
  readonly now: () => number
  readonly wait: (ms: number, run: () => void) => () => void
}
const HANDS: Hands = {
  now: () => Date.now(),
  wait: (ms, run) => {
    const timer = setTimeout(run, ms)
    return () => clearTimeout(timer)
  },
}
/** One that runs. Only its events change it. */
export type Live<S, E> = ReturnType<typeof live<S, E, unknown>>
/**
 * One that runs in a page or a program. It wakes by itself when its time comes, and hands out its jobs one after the other:
 * `work` does one, or starts it. What comes of it is an event: `hear` it.
 */
export const live = <S, E, J>(
  m: Runs<S, E, J>,
  work: (job: J) => void,
  { from = m.start, hands = HANDS }: { readonly from?: S; readonly hands?: Hands } = {},
) => {
  let state = from
  const owed: Array<J> = []
  let working = false
  let asleep = false
  let alarm: { readonly due: number; readonly stop: () => void } | undefined
  const watch = new Set<() => void>()
  /** One that throws stops nothing else, and whoever listens for errors hears it. */
  const alone = (run: () => void) => {
    try {
      run()
    } catch (why) {
      hands.wait(0, () => {
        throw why
      })
    }
  }
  let latest = hands.now()
  /** It never goes back. Somebody sets the clock, and what comes in a minute would come an hour and a minute later. */
  const time = (at = hands.now()) => (latest = Math.max(latest, at))
  const set = (due: number | undefined) => {
    if (due === alarm?.due) return
    alarm?.stop()
    alarm = undefined
    if (due === undefined || asleep) return
    const left = Math.max(0, due - time())
    // Longer than this a timer comes at once.
    const ms = Math.min(left, 2 ** 31 - 1)
    const until = latest + ms
    const rings = () => {
      alarm = undefined
      time(until)
      move()
    }
    alarm = { due, stop: hands.wait(ms, rings) }
  }
  const move = (...told: ReadonlyArray<E>) => {
    const to = next(m, state, time(), ...told)
    const moved = to.state !== state
    state = to.state
    set(to.due)
    owed.push(...to.jobs)
    if (moved) for (const see of Array.from(watch)) alone(see)
    // One that is told something while it does a job does that one first.
    if (working) return
    working = true
    while (owed.length > 0) {
      for (const job of owed.splice(0, 1)) alone(() => work(job))
    }
    working = false
  }
  m[SURE]?.()
  const first = first_due(m, state)
  set(first && number_of(first[0]))
  return {
    get state(): S {
      return state
    },
    hear: (e: E) => move(e),
    /** All whose time has come. It does that by itself, until it is stopped: then this starts it again. */
    wake: () => {
      asleep = false
      move()
    },
    /** It wakes no more by itself. */
    stop: () => {
      asleep = true
      set(undefined)
    },
    /** Runs `see` after each change, and gives what ends that: `useSyncExternalStore(it.subscribe, () => it.state)`. */
    subscribe: (see: () => void) => {
      watch.add(see)
      return () => void watch.delete(see)
    },
  }
}
