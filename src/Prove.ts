/** The proof: every event in every state there is, every law, and nothing left unsaid. */
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import * as String from 'effect/String'

import { at, come_to, is_due, ms_of, number_of, Sealed, SURE, typed } from './Live.ts'
import type { Time } from './Live.ts'
import { looks_at, refuse, wrong_of } from './Machine.ts'
import type { Machine, Move, Tagged } from './Machine.ts'
import { table_of } from './Rows.ts'
import { age, is_id, is_turn, lines, numbered, renamed, said, type_of } from './Shape.ts'
import type { Each, Shape, Tried, Type } from './Shape.ts'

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
      const why = wrong_of(cause).message
      return refuse(way.length === 0 ? why : `${why}, after ${Array.join(way, '; ')}`)
    }
  }
  return Array.map(all, ({ node }) => node)
}

/** Where a machine could learn, by itself, what it was not told. */
const OUTSIDE =
  'Date Temporal performance crypto fetch process document location navigator localStorage sessionStorage'
/** What Blood's compiler refuses, taken away for as long as `run` takes: nothing else runs meanwhile. */
export const alone = <A>(run: () => A): A => {
  const take = (of: object, name: string) => {
    const was = Object.getOwnPropertyDescriptor(of, name)
    Reflect.defineProperty(of, name, { configurable: true, get: () => looks_at(name) })
    return () =>
      was === undefined ? Reflect.deleteProperty(of, name) : Reflect.defineProperty(of, name, was)
  }
  const names = String.split(OUTSIDE, ' ')
  const back = [take(Math, 'random'), ...Array.map(names, (name) => take(globalThis, name))]
  try {
    return run()
  } finally {
    for (const put of back) put()
  }
}

/** One event in one state, and what comes of it. */
interface Answer<S, E, J> extends Move<S, E, J> {
  readonly nothing: boolean
  readonly on: ReadonlyArray<string>
  readonly then: string
}
/** Tries every event in every state it can come to. Throws `Wrong`, or gives every move there is. */
export const proof_of = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
  const state = type_of('a state', m.state)
  const event = type_of('an event', m.event)
  const job = type_of('a job', m.job)
  const due = (s: S) => m.due?.(s) ?? []
  // A machine can only ask whether two ids are the same, and which of two turns is newer. So a state holds the first ids there
  // are, and its turns have room before, between and after them for all that an event brings. That is every way there is.
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const room = event.most('~') + 1
  const tried: Tried = {
    ids: Array.makeBy(Math.max(2, state.most('#') + event.most('#')), (i) => letters[i] ?? `a${i}`),
    turns: Array.range(1, Math.max(2, (state.most('~') + 1) * room - 1)),
  }
  const rank = (word = '') => Number(String.slice(1)(word))
  const placed = (s: S): S => {
    const words = state.words(s)
    const ids = Array.dedupe(Array.filter(words, is_id))
    const turns = numbered('~', age)(words)
    return state.copy(s, (held, mark) => {
      if (mark === '#') return tried.ids[ids.indexOf(`#${globalThis.String(held)}`)]
      return mark === '~' ? rank(turns[words.indexOf(`~${globalThis.String(held)}`)]) * room : held
    })
  }
  const events = event.all(tried, 5_000)
  const laws = Record.toEntries(m.breaks)

  const seal = (held: unknown) =>
    new Sealed(held, () => looks_at('what an id, a turn or a time holds'))
  const seals = new Map<unknown, Sealed>()
  /** Nobody can look into it, and no time is the same as another. */
  const sealed: Each = (held, mark) => {
    if (mark === '' || mark === '@') return mark === '' ? held : seal(held)
    const one = seals.get(held) ?? seal(held)
    seals.set(held, one)
    return one
  }
  /** Every time is the same. */
  const stopped: Each = (held, mark) => (mark === '@' ? 0 : held)
  const ask = (s: S, e: E, ms: number, each: Each) => {
    const jobs: Array<J> = []
    const plus = (time: Time) => typed(is_due, each(number_of(at(ms + ms_of(time))), '@', ''))
    const to = m.on(state.copy(s, each), event.copy(e, each), { plus }, jobs)
    return {
      to: state.copy(to, Sealed.open),
      jobs: Array.map(jobs, (one) => job.copy(one, Sealed.open)),
    }
  }
  /** What it becomes, and what it owes for that. */
  const says = ({ to, jobs }: { readonly to: S; readonly jobs: ReadonlyArray<J> }) => [
    ...state.words(to),
    ...Array.flatMap(jobs, (one) => ['+', ...job.words(one)]),
  ]
  /** Asked with what can not be looked into, again a minute later, and when all times are one: it has to say the same. */
  const move = (from: S, e: E): Answer<S, E, J> => {
    const one = ask(from, e, 0, sealed)
    const again = ask(from, e, 60_000, Sealed.open)
    const [on, then] = [event.words(e), lines(says(one))]
    if (then !== lines(says(again)) || then !== lines(says(ask(from, e, 0, stopped))))
      refuse(`on ${said(on)} ${said(state.words(from))} says something else when it is asked again`)
    const nothing = again.jobs.length === 0 && state.write(again.to) === state.write(from)
    return { from, e, ...one, nothing, on, then }
  }
  const moves_on = (one: Answer<S, E, J>) =>
    lines(state.words(one.to)) !== lines(state.words(one.from))
  /** Those where an id or a turn in the event makes no difference: with any other in its place it goes the same way. */
  const for_any = (all: ReadonlyArray<Answer<S, E, J>>) => {
    const same = new Set<Answer<S, E, J>>()
    for (let i = 0; i < Math.max(0, ...Array.map(all, ({ on }) => on.length)); i++) {
      const marked = Array.filter(all, ({ on: { [i]: word = '' } }) => is_id(word) || is_turn(word))
      const alike = Array.groupBy(marked, ({ on }) =>
        lines(Array.map(on, (word, at) => (at === i ? '' : word))),
      )
      for (const some of Record.values(alike))
        if (some.length > 1 && Array.every(some, ({ then }) => then === some[0].then))
          for (const one of some) same.add(one)
    }
    return same
  }
  /** Refuses what opens as something else than what it was when it was saved. */
  const comes_back = <A>(type: Type<A>, one: A, name: string) => {
    const same = (again: A) =>
      type.kind(again) === type.kind(one) && type.write(again) === type.write(one)
    if (!Option.exists(type.read(type.write(one)), same))
      refuse(`${name} is saved as ${type.write(one)}, which opens as something else`)
  }

  /** Everything that has to be so in one state. Gives all that can come of it. */
  const right = (s: S): ReadonlyArray<Answer<S, E, J>> => {
    const here = said(state.words(s))
    comes_back(state, s, here)
    // It is `now`, and stays so: all that has come by then has to come to an end.
    for (const [now] of due(s)) {
      const been = new Set<string>()
      come_to(m, s, number_of(now), (at, e) => {
        if (been.has(state.write(at)))
          refuse(`${here}: when its time comes it comes again at once, for ever`)
        been.add(state.write(at))
        return ask(at, e, number_of(now), Sealed.open).to
      })
    }
    const all = Array.map(events, (e) => move(s, e))
    const any = for_any(all)
    for (const one of all) {
      const to = state.words(one.to)
      const on = `${here} on ${said(one.on)} -> ${said(to)}`
      for (const [law, breaks] of laws) if (breaks(one)) refuse(`it breaks ${law}: ${on}`)
      if (due(one.to).length !== Array.filter(to, (word) => word === '@due').length)
        refuse(`it holds a time that never comes: ${on}`)
      for (const each of one.jobs) comes_back(job, each, `the job ${said(job.words(each))}`)
      if (moves_on(one) && any.has(one))
        refuse(`it goes the same way whichever id it says, so compare it or keep it: ${on}`)
    }
    const silent = Array.flatMap(all, ({ nothing, e }): ReadonlyArray<string> =>
      nothing ? [e._tag] : [],
    )
    const claimed: ReadonlyArray<string> = m.ignores(s)
    for (const one of Array.difference(silent, claimed))
      refuse(
        `${here} does nothing on ${one}, and does not say so: answer it, or put it in \`ignores\``,
      )
    for (const one of Array.difference(claimed, silent))
      refuse(`${here} says that it ignores ${one}, and it always answers that`)
    if (m.ends?.(s) !== true && !Array.some(all, moves_on))
      refuse(`nothing leaves ${here}: say so in \`ends\`, or let something`)
    return all
  }

  /** Every state, right or wrong, with as many ids and turns as there is room for. */
  const mistaken = () => {
    const { ids, turns } = tried
    const fewer = (most: number): Tried => ({
      ids: Array.take(ids, most),
      turns: Array.filter(turns, (_, i) => i % Math.ceil(turns.length / most) === 0),
    })
    let few = Math.max(ids.length, turns.length)
    while (few > 2 && state.size(fewer(few)) > 20_000) few--
    return state.all(fewer(few), 200_000)
  }

  const table = m.saved && table_of(m.saved.table)
  /** Everything that was ever written has to open. Gives it, and refuses what can be written and is not in it. */
  const saved = <A>(type: Type<A>, was: ReadonlyArray<Schema.Json> = [], can: string) => {
    const past = Array.map(was, (each) => {
      // @effect-diagnostics-next-line globalJson:off It is plain JSON already.
      const text = JSON.stringify(each)
      return Option.getOrElse(type.read(text), () =>
        refuse(
          `${text} was saved, and does not open any more: what was released may still be there`,
        ),
      )
    })
    const known = new Set(Array.map(past, type.kind))
    const holds = (all: ReadonlyArray<A>) => {
      for (const one of all)
        if (table !== undefined && !known.has(type.kind(one)))
          refuse(`it can ${can} ${type.write(one)}, which is not in \`saved\`: add it there`)
    }
    return { past, holds }
  }
  const rows = saved(state, m.saved?.states, 'be saved as')
  const owed = saved(job, m.saved?.jobs, 'owe')

  const all: Array<Answer<S, E, J>> = []
  const states = explore([m.start, ...rows.past], state.kind, (s) => {
    const moves = right(placed(s))
    all.push(...moves)
    return Array.map(moves, (one) => [said(one.on), one.to])
  })
  rows.holds(states)
  owed.holds(Array.flatMap(all, ({ jobs }) => jobs))
  const real = Array.filter(all, (one) => !one.nothing)
  const heard = new Set(Array.map(real, ({ e }) => event.kind(e)))
  for (const e of events)
    if (!heard.has(event.kind(e))) refuse(`no state answers ${said(event.words(e))}`)
  const met = new Set<Shape>()
  for (const s of states) state.words(s, (one) => met.add(one))
  for (const one of state.cases) if (!met.has(one)) refuse(`nothing leads to ${one.name}`)
  const asked = new Set<Shape>()
  for (const { jobs } of all) for (const one of jobs) job.words(one, (is) => asked.add(is))
  for (const one of job.cases) if (!asked.has(one)) refuse(`nothing asks for ${one.name}`)
  // Some single mistake has to break it: another state than the one it goes to, the jobs of another move, or one forgotten.
  const mistakes = [
    ...Array.map(mistaken(), (to) => ({ to })),
    ...Array.flatMap(all, ({ jobs }) => [
      { jobs },
      ...Array.map(jobs, (_, at) => ({ jobs: Array.remove(jobs, at) })),
    ]),
  ]
  for (const [law, breaks] of laws)
    if (!Array.some(mistakes, (is) => Array.some(all, (one) => breaks({ ...one, ...is }))))
      refuse(`nothing could break ${law}: it says nothing`)
  const line = (one: Answer<S, E, J>) =>
    said(renamed([...state.words(one.from), 'on', ...one.on, '->', ...says(one)]))
  return lines(Array.dedupe(Array.map(real, line)))
}

/**
 * Tries every event in every state it can come to, in a test. Fails with what is wrong and the shortest way there, or gives
 * every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`: keep them in the
 * test, one on each line, so that a change to one is seen.
 */
export const prove = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) =>
  Effect.try({ try: () => alone(() => proof_of(m)), catch: wrong_of })

/** Checks the types of a machine. Anywhere but in production it is proved too, the first time that it runs. */
export const make = <const S, const E extends Tagged, J, L extends string, M>(
  m: M & Machine<S, E, J, L>,
): M & Machine<S, E, J, L> => {
  // @effect-diagnostics-next-line processEnv:off A bundler puts the word there, and leaves the proof out of what is released.
  if (process.env.NODE_ENV === 'production') return m
  let sure = false
  const prove_once = () => {
    if (!sure) alone(() => proof_of(m))
    sure = true
  }
  return { ...m, [SURE]: prove_once }
}
