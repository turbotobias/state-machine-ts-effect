/** The proof: every event in every state there is, every law, and nothing left unsaid. */
import * as Array from 'effect/Array'
import * as Duration from 'effect/Duration'
import * as Option from 'effect/Option'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'

import { Due, first_due, Looked, number_of, Sealed, typed } from './Machine.ts'
import type { Machine, Move, Now } from './Machine.ts'
import {
  case_name,
  cases,
  copy,
  endless,
  every,
  is_id,
  is_turn,
  kind,
  refuse,
  renamed,
  said,
  same_ids,
  shape_of,
  size,
  text_of,
  TRIED,
  words,
  Wrong,
} from './Shape.ts'
import type { Each, Shape, Text } from './Shape.ts'

/** What a proof leaves behind: every kind of state it can be in, and every move. */
export interface Proof {
  readonly kinds: ReadonlySet<string>
  readonly moves: string
}

/**
 * Everything there is, from `starts` and on, the nearest first. `next` says what each leads to, or refuses it: then the
 * steps that led there are told.
 */
export const explore = <N>(
  starts: ReadonlyArray<N>,
  key: (node: N) => string,
  next: (node: N) => ReadonlyArray<readonly [step: string, to: N]>,
): ReadonlyArray<N> => {
  const known = new Set<string>()
  const all: Array<{ readonly node: N; readonly way: ReadonlyArray<string> }> = []
  const see = (node: N, way: ReadonlyArray<string>) => {
    const name = key(node)
    if (!known.has(name)) all.push({ node, way })
    known.add(name)
  }
  for (const node of starts) see(node, [])
  for (const { node, way } of all) {
    try {
      for (const [step, to] of next(node)) see(to, [...way, step])
    } catch (cause) {
      const why = is_said(cause) ? cause.message : `it throws ${String(cause)}`
      return refuse(way.length === 0 ? why : `${why}, after ${Array.join(way, '; ')}`)
    }
  }
  return Array.map(all, ({ node }) => node)
}

/** Where a machine could learn, by itself, what it was not told. */
const OUTSIDE = [
  'Date',
  'Temporal',
  'performance',
  'crypto',
  'fetch',
  'process',
  'document',
  'location',
  'navigator',
  'localStorage',
  'sessionStorage',
]
/** What Blood's compiler refuses, taken away for as long as `run` takes: nothing else runs meanwhile. */
const alone = <A>(run: () => A): A => {
  const kept = Array.map(
    [{ of: Math, name: 'random' }, ...Array.map(OUTSIDE, (name) => ({ of: globalThis, name }))],
    (one) => ({ ...one, was: Object.getOwnPropertyDescriptor(one.of, one.name) }),
  )
  for (const { of, name } of kept)
    Reflect.defineProperty(of, name, {
      configurable: true,
      get: () => {
        throw Looked.make({ at: name })
      },
    })
  try {
    return run()
  } finally {
    for (const { of, name, was } of kept)
      if (was === undefined) Reflect.deleteProperty(of, name)
      else Reflect.defineProperty(of, name, was)
  }
}

const lines = Array.join('\n')
const is_due = Schema.is(Due)
const is_said = Schema.is(Schema.Union([Wrong, Looked]))

/** One event in one state, and what comes of it. */
interface Tried<S, E, J> extends Move<S, E, J> {
  readonly nothing: boolean
  readonly on: ReadonlyArray<string>
  readonly then: string
}
const NOT_THERE =
  'which is not in `saved`: add it there, and take nothing away that was ever released'

const search = <S, E extends { readonly _tag: string }, J, L extends string>(
  m: Machine<S, E, J, L>,
): Proof => {
  const state = shape_of('a state', m.state)
  const event = shape_of('an event', m.event)
  const job = shape_of('a job', m.job)
  if (size(event) > 5_000) endless('an event')
  if (size(state) > 100_000) endless('a state')
  const is_state = Schema.is(m.state)
  const is_event = Schema.is(m.event)
  const is_job = Schema.is(m.job)
  const state_text = text_of(m.state)
  const job_text = text_of(m.job)
  const state_words = (s: S) => words(state, s)
  const event_words = (e: E) => words(event, e)
  const job_words = (j: J) => words(job, j)
  const due = (s: S) => m.due?.(s) ?? []
  const events = Array.map(every(event), (e) => typed(is_event, copy(event, e, Sealed.open)))
  const laws = Record.toEntries(m.breaks)

  const seals = new Map<unknown, Sealed>()
  /** Nobody can look into it, and no time is the same as another. */
  const seal: Each = (held, mark) => {
    if (typeof held !== 'string' && typeof held !== 'number') return held
    const one = (mark === '@' ? undefined : seals.get(held)) ?? new Sealed(held)
    seals.set(held, one)
    return one
  }
  /** Every time is the same. */
  const stopped: Each = (held, mark) => (mark === '@' ? 0 : held)
  const now_at = (ms: number, each: Each): Now => ({
    plus: (time) => typed(is_due, each(ms + Duration.toMillis(time), '@')),
  })
  const ask = (s: S, e: E, ms: number, each: Each) => {
    const jobs: Array<J> = []
    const to = m.on(
      typed(is_state, copy(state, s, each)),
      typed(is_event, copy(event, e, each)),
      now_at(ms, each),
      jobs,
    )
    return {
      to: typed(is_state, copy(state, to, Sealed.open)),
      jobs: Array.map(jobs, (one) => typed(is_job, copy(job, one, Sealed.open))),
    }
  }
  /** Asked with what can not be looked into, again a minute later, and when all times are one: it has to say the same. */
  const move = (from: S, e: E): Tried<S, E, J> => {
    const one = ask(from, e, 0, seal)
    const again = ask(from, e, 60_000, Sealed.open)
    const on = event_words(e)
    const says = ({ to, jobs }: typeof one) =>
      lines(Array.flatMap([state_words(to), ...Array.map(jobs, job_words)], Array.prepend('+')))
    const then = says(one)
    if (then !== says(again) || then !== says(ask(from, e, 0, stopped)))
      return refuse(
        `on ${said(on)} ${said(state_words(from))} says something else when it is asked again`,
      )
    const nothing = again.jobs.length === 0 && state_text.write(again.to) === state_text.write(from)
    return { from, e, ...one, nothing, on, then }
  }
  /** Whether it opens as what it was when it was saved. */
  const comes_back = <A>(shape: Shape, text: Text<A>, one: A) =>
    Option.exists(
      text.read(text.write(one)),
      (again) =>
        kind(words(shape, again)) === kind(words(shape, one)) &&
        text.write(again) === text.write(one),
    )

  /** Everything that has to be so in one state. Gives all that can come of it. */
  const right = (s: S): ReadonlyArray<Tried<S, E, J>> => {
    const here = said(state_words(s))
    if (!comes_back(state, state_text, s))
      refuse(`${here} is saved as ${state_text.write(s)}, which opens as something else`)
    // It is `now`, and stays so: whatever has come by then is told, one after the other, and has to come to an end.
    for (const [now] of due(s)) {
      const been = new Set<string>()
      let at = s
      for (;;) {
        const next = Option.filter(first_due(m, at), ([time]) => number_of(time) <= number_of(now))
        if (Option.isNone(next)) break
        if (been.has(state_text.write(at)))
          refuse(`${here}: when its time comes it comes again at once, for ever`)
        been.add(state_text.write(at))
        at = ask(at, next.value[1], number_of(now), Sealed.open).to
      }
    }
    const all = Array.map(events, (e) => move(s, e))
    for (const one of all) {
      const on = `${here} on ${said(one.on)} -> ${said(state_words(one.to))}`
      for (const [law, breaks] of laws) if (breaks(one)) refuse(`it breaks ${law}: ${on}`)
      if (
        due(one.to).length !== Array.filter(state_words(one.to), (word) => word === '@due').length
      )
        refuse(`it holds a time that never comes: ${on}`)
      const held = [...state_words(s), ...one.on]
      if (Math.max(Array.filter(held, is_id).length, Array.filter(held, is_turn).length) > TRIED)
        refuse(`more ids at once than the ${TRIED} it is tried with: ${on}`)
      for (const each of one.jobs)
        if (!comes_back(job, job_text, each))
          refuse(
            `the job ${said(job_words(each))} is saved as ${job_text.write(each)}, which opens as something else`,
          )
      if (moves_on(one) && for_any(one, all))
        refuse(`it goes the same way whichever id it says, so compare it or keep it: ${on}`)
    }
    const silent = new Set<string>(
      Array.map(
        Array.filter(all, (one) => one.nothing),
        ({ e }) => e._tag,
      ),
    )
    const claimed = new Set<string>(m.ignores(s))
    for (const one of silent)
      if (!claimed.has(one))
        refuse(
          `${here} does nothing on ${one}, and does not say so: answer it, or put it in \`ignores\``,
        )
    for (const one of claimed)
      if (!silent.has(one))
        refuse(`${here} says that it ignores ${one}, and it always answers that`)
    if (m.ends?.(s) !== true && !Array.some(all, moves_on))
      refuse(`nothing leaves ${here}: say so in \`ends\`, or let something`)
    return all
  }
  const moves_on = (one: Tried<S, E, J>) =>
    !one.nothing && lines(state_words(one.to)) !== lines(state_words(one.from))
  /** Whether an id in the event makes no difference to what it does. */
  const for_any = (one: Tried<S, E, J>, all: ReadonlyArray<Tried<S, E, J>>) =>
    Array.some(one.on, (word, i) => {
      if (!is_id(word) && !is_turn(word)) return false
      const others = Array.filter(
        all,
        ({ on }) =>
          on.length === one.on.length && Array.every(on, (w, k) => (w === one.on[k]) !== (k === i)),
      )
      return others.length > 0 && Array.every(others, ({ then }) => then === one.then)
    })

  const read = <A>(text: Text<A>, each: Schema.Json, why: (written: string) => string): A => {
    const written = text_of(Schema.Json).write(each)
    return Option.getOrElse(text.read(written), () =>
      refuse(`${why(written)} does not open any more`),
    )
  }
  const table = m.saved?.table
  if (table !== undefined && !/^[a-z_]+$/.test(table))
    refuse(`a table is named with a to z and _, and not ${table}`)
  const past = Array.map(m.saved?.states ?? [], (each) =>
    read(state_text, each, (text) => `what was saved as ${text}`),
  )
  const owed = Array.map(m.saved?.jobs ?? [], (each) =>
    read(job_text, each, (text) => `the job ${text} may still be owed, and`),
  )
  const written = new Set(Array.map(past, (s) => kind(state_words(s))))
  const known_jobs = new Set(Array.map(owed, (j) => kind(job_words(j))))

  const all: Array<Tried<S, E, J>> = []
  const states = explore(
    [m.start, ...past],
    (s) => lines(same_ids(state_words(s))),
    (s) => {
      const moves = right(s)
      all.push(...moves)
      return Array.map(moves, (one) => [said(one.on), one.to])
    },
  )
  const met = new Set<Shape>()
  for (const s of states) {
    words(state, s, (one) => met.add(one))
    if (m.saved !== undefined && !written.has(kind(state_words(s))))
      refuse(`it can be saved as ${state_text.write(s)}, ${NOT_THERE}`)
  }
  for (const j of Array.flatMap(all, ({ jobs }) => jobs))
    if (m.saved !== undefined && !known_jobs.has(kind(job_words(j))))
      refuse(`it can owe ${job_text.write(j)}, ${NOT_THERE}`)
  const real = Array.filter(all, (one) => !one.nothing)
  const heard = new Set(Array.map(real, ({ on }) => kind(on)))
  for (const e of events)
    if (!heard.has(kind(event_words(e)))) refuse(`no state answers ${said(event_words(e))}`)
  for (const one of cases(state)) if (!met.has(one)) refuse(`nothing leads to ${case_name(one)}`)
  // Some single mistake has to break it: another state than the one it goes to, or the jobs of another move.
  const any_state = Array.map(every(state), (s) => typed(is_state, copy(state, s, Sealed.open)))
  for (const [law, breaks] of laws)
    if (
      !Array.some(any_state, (to) => Array.some(all, (one) => breaks({ ...one, to }))) &&
      !Array.some(all, (one) => Array.some(all, ({ jobs }) => breaks({ ...one, jobs })))
    )
      refuse(`nothing could break ${law}: it says nothing`)
  const line = (one: Move<S, E, J>) =>
    said(
      renamed([
        ...state_words(one.from),
        'on',
        ...event_words(one.e),
        '->',
        ...state_words(one.to),
        ...Array.flatMap(one.jobs, (each) => ['+', ...job_words(each)]),
      ]),
    )
  return {
    kinds: new Set(Array.map(states, (s) => kind(state_words(s)))),
    moves: lines(Array.dedupe(Array.map(real, line))),
  }
}

/** Tries every event in every state it can come to. Throws `Wrong`. */
export const proof_of = <S, E extends { readonly _tag: string }, J, L extends string>(
  m: Machine<S, E, J, L>,
): Proof => alone(() => search(m))
