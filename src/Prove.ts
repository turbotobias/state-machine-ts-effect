/** The proof: every event in every state there is, every law, and nothing left unsaid. */
import * as Array from 'effect/Array'
import * as Duration from 'effect/Duration'
import * as Option from 'effect/Option'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import * as String from 'effect/String'

import { come_to, Due, looks_at, number_of, refuse, Sealed, typed, Wrong } from './Machine.ts'
import type { Machine, Move, Tagged } from './Machine.ts'
import { Table } from './Rows.ts'
import { is_id, is_turn, lines, renamed, said, same_ids, TRIED, type_of } from './Shape.ts'
import type { Each, Shape, Type } from './Shape.ts'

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
      const why = Schema.is(Wrong)(cause) ? cause.message : `it throws ${globalThis.String(cause)}`
      return refuse(way.length === 0 ? why : `${why}, after ${Array.join(way, '; ')}`)
    }
  }
  return Array.map(all, ({ node }) => node)
}

/** Where a machine could learn, by itself, what it was not told. */
const OUTSIDE =
  'Date Temporal performance crypto fetch process document location navigator localStorage sessionStorage'
/** What Blood's compiler refuses, taken away for as long as `run` takes: nothing else runs meanwhile. */
const alone = <A>(run: () => A): A => {
  const all = [
    { of: Math, name: 'random' },
    ...Array.map(String.split(OUTSIDE, ' '), (name) => ({ of: globalThis, name })),
  ]
  const kept = Array.map(all, ({ of, name }) => Object.getOwnPropertyDescriptor(of, name))
  for (const { of, name } of all)
    Reflect.defineProperty(of, name, { configurable: true, get: () => looks_at(name) })
  try {
    return run()
  } finally {
    for (const [{ of, name }, was] of Array.zip(all, kept))
      if (was === undefined) Reflect.deleteProperty(of, name)
      else Reflect.defineProperty(of, name, was)
  }
}

/** One event in one state, and what comes of it. */
interface Tried<S, E, J> extends Move<S, E, J> {
  readonly nothing: boolean
  readonly on: ReadonlyArray<string>
  readonly then: string
}
const search = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
  const state = type_of('a state', m.state, 100_000)
  const event = type_of('an event', m.event, 5_000)
  const job = type_of('a job', m.job)
  const due = (s: S) => m.due?.(s) ?? []
  const events = event.all()
  const laws = Record.toEntries(m.breaks)

  const seals = new Map<unknown, Sealed>()
  /** Nobody can look into it, and no time is the same as another. */
  const sealed: Each = (held, mark) => {
    if (mark === '' || mark === '@') return mark === '' ? held : new Sealed(held)
    const one = seals.get(held) ?? new Sealed(held)
    seals.set(held, one)
    return one
  }
  /** Every time is the same. */
  const stopped: Each = (held, mark) => (mark === '@' ? 0 : held)
  const ask = (s: S, e: E, ms: number, each: Each) => {
    const jobs: Array<J> = []
    const plus = (time: Duration.Input) =>
      typed(Schema.is(Due), each(ms + Duration.toMillis(time), '@', ''))
    const to = m.on(state.copy(s, each), event.copy(e, each), { plus }, jobs)
    return {
      to: state.copy(to, Sealed.open),
      jobs: Array.map(jobs, (one) => job.copy(one, Sealed.open)),
    }
  }
  /** Asked with what can not be looked into, again a minute later, and when all times are one: it has to say the same. */
  const move = (from: S, e: E): Tried<S, E, J> => {
    const one = ask(from, e, 0, sealed)
    const again = ask(from, e, 60_000, Sealed.open)
    const on = event.words(e)
    const says = ({ to, jobs }: typeof one) =>
      lines(
        Array.flatMap(
          [state.words(to), ...Array.map(jobs, (j) => job.words(j))],
          Array.prepend('+'),
        ),
      )
    const then = says(one)
    if (then !== says(again) || then !== says(ask(from, e, 0, stopped)))
      refuse(`on ${said(on)} ${said(state.words(from))} says something else when it is asked again`)
    const nothing = again.jobs.length === 0 && state.write(again.to) === state.write(from)
    return { from, e, ...one, nothing, on, then }
  }
  const moves_on = (one: Tried<S, E, J>) =>
    !one.nothing && lines(state.words(one.to)) !== lines(state.words(one.from))
  /** Whether an id in the event makes no difference to what it does. */
  const for_any = ({ on, then }: Tried<S, E, J>, all: ReadonlyArray<Tried<S, E, J>>) =>
    Array.some(on, (word, i) => {
      if (!is_id(word) && !is_turn(word)) return false
      const differs = (one: Tried<S, E, J>) =>
        one.on.length === on.length && Array.every(one.on, (w, k) => (w === on[k]) !== (k === i))
      const others = Array.filter(all, differs)
      return others.length > 0 && Array.every(others, (one) => one.then === then)
    })
  /** Refuses what opens as something else than what it was when it was saved. */
  const comes_back = <A>(type: Type<A>, one: A, name: string) => {
    const same = (again: A) =>
      type.kind(again) === type.kind(one) && type.write(again) === type.write(one)
    if (!Option.exists(type.read(type.write(one)), same))
      refuse(`${name} is saved as ${type.write(one)}, which opens as something else`)
  }

  /** Everything that has to be so in one state. Gives all that can come of it. */
  const right = (s: S): ReadonlyArray<Tried<S, E, J>> => {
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
    for (const one of all) {
      const to = state.words(one.to)
      const on = `${here} on ${said(one.on)} -> ${said(to)}`
      for (const [law, breaks] of laws) if (breaks(one)) refuse(`it breaks ${law}: ${on}`)
      if (due(one.to).length !== Array.filter(to, (word) => word === '@due').length)
        refuse(`it holds a time that never comes: ${on}`)
      const held = [...state.words(s), ...one.on]
      if (Math.max(Array.filter(held, is_id).length, Array.filter(held, is_turn).length) > TRIED)
        refuse(`more ids at once than the ${TRIED} it is tried with: ${on}`)
      for (const each of one.jobs) comes_back(job, each, `the job ${said(job.words(each))}`)
      if (moves_on(one) && for_any(one, all))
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

  const table = m.saved?.table
  if (table !== undefined && !Schema.is(Table)(table))
    return refuse(`a table is named with a to z and _, and not ${table}`)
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

  const all: Array<Tried<S, E, J>> = []
  const states = explore(
    [m.start, ...rows.past],
    (s) => lines(same_ids(state.words(s))),
    (s) => {
      const moves = right(s)
      all.push(...moves)
      return Array.map(moves, (one) => [said(one.on), one.to])
    },
  )
  rows.holds(states)
  owed.holds(Array.flatMap(all, ({ jobs }) => jobs))
  const real = Array.filter(all, (one) => !one.nothing)
  const heard = new Set(Array.map(real, ({ e }) => event.kind(e)))
  for (const e of events)
    if (!heard.has(event.kind(e))) refuse(`no state answers ${said(event.words(e))}`)
  const met = new Set<Shape>()
  for (const s of states) state.words(s, (one) => met.add(one))
  for (const one of state.cases) if (!met.has(one)) refuse(`nothing leads to ${one.name}`)
  // Some single mistake has to break it: another state than the one it goes to, or the jobs of another move.
  const any = state.all()
  for (const [law, breaks] of laws)
    if (
      !Array.some(any, (to) => Array.some(all, (one) => breaks({ ...one, to }))) &&
      !Array.some(all, (one) => Array.some(all, ({ jobs }) => breaks({ ...one, jobs })))
    )
      refuse(`nothing could break ${law}: it says nothing`)
  const line = ({ from, on, to, jobs }: Tried<S, E, J>) => {
    const owes = Array.flatMap(jobs, (each) => ['+', ...job.words(each)])
    return said(renamed([...state.words(from), 'on', ...on, '->', ...state.words(to), ...owes]))
  }
  return {
    state,
    job,
    table,
    kinds: new Set(Array.map(states, state.kind)),
    moves: lines(Array.dedupe(Array.map(real, line))),
  }
}

/** Tries every event in every state it can come to. Throws `Wrong`. What it leaves is all that a program needs. */
export const proof_of = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) =>
  alone(() => search(m))
