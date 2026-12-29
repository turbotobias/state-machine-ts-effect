/** The proof: every event in every state there is, every law, and nothing left unsaid. */
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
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

/** One event in one state, and what comes of it: also in words. */
interface Answer<S, E, J> extends Move<S, E, J> {
  readonly nothing: boolean
  readonly moves: boolean
  readonly on: ReadonlyArray<string>
  readonly says: ReadonlyArray<string>
  readonly then: string
}
/** Worked out the first time that it is asked for. */
const once = <A, B>(run: (one: A) => B) => {
  const known = new Map<A, { readonly is: B }>()
  return (one: A): B => {
    const kept = known.get(one) ?? { is: run(one) }
    known.set(one, kept)
    return kept.is
  }
}
/** One of every kind, then a second of every kind, and so on: those of a kind far from each other. */
const by_turns = <A>(all: ReadonlyArray<A>, kind: (one: A) => string) => {
  const kinds = new Map<string, Array<A>>()
  for (const one of all) {
    const same = kinds.get(kind(one)) ?? []
    same.push(one)
    kinds.set(kind(one), same)
  }
  const rows = Array.map(Array.fromIterable(kinds.values()), (same) => {
    const half = Math.ceil(same.length / 2)
    return Array.map(same, (_, i) => same[i % 2 === 0 ? i / 2 : half + (i - 1) / 2])
  })
  const spread: Array<A> = []
  const longest = Math.max(0, ...Array.map(rows, Array.length))
  for (let i = 0; i < longest; i++)
    for (const row of rows) {
      const one = row[i]
      if (one !== undefined) spread.push(one)
    }
  return spread
}
/** Whether `is` holds for some pair: the first of both are asked first. */
const some_pair = <A, B>(
  as: ReadonlyArray<A>,
  bs: ReadonlyArray<B>,
  is: (a: A, b: B) => boolean,
) => {
  for (let n = 0; n < Math.max(as.length, bs.length); n++) {
    const [new_a, new_b] = [as[n], bs[n]]
    if (new_b !== undefined)
      for (let i = 0; i <= n; i++) {
        const a = as[i]
        if (a === undefined) break
        if (is(a, new_b)) return true
      }
    if (new_a !== undefined)
      for (let j = 0; j < n; j++) {
        const b = bs[j]
        if (b === undefined) break
        if (is(new_a, b)) return true
      }
  }
  return false
}
/** Tries every event in every state it can come to. Throws `Wrong`, or gives every move there is. */
export const proof_of = <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
  const state = type_of('a state', m.state)
  const event = type_of('an event', m.event)
  const job = type_of('a job', m.job)
  const due = (s: S) => m.due?.(s) ?? []
  // A machine can only ask whether two ids are the same, and which of two turns is newer. So a state holds the first ids there
  // are, and turns with room between them; and an event is tried once for each place that what it holds can have beside
  // those: the same as one of them, or between. That is every way there is.
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const ids = Array.makeBy(state.most('#') + event.most('#') + 1, (i) => letters[i] ?? `a${i}`)
  const room = 2 ** (event.most('~') + 1)
  const top = (state.most('~') + 1) * room
  const places = (line: ReadonlyArray<number>) => {
    const ends = [0, ...line, top]
    return [...line, ...Array.zipWith(ends, Array.drop(ends, 1), (a, b) => (a + b) / 2)]
  }
  const rank = (word = '') => Number(String.slice(1)(word))
  const placed = (s: S): S => {
    const words = state.words(s)
    const been = Array.dedupe(Array.filter(words, is_id))
    const turns = numbered('~', age)(words)
    return state.copy(s, (held, mark) => {
      if (mark === '#') return ids[been.indexOf(`#${globalThis.String(held)}`)]
      return mark === '~' ? rank(turns[words.indexOf(`~${globalThis.String(held)}`)]) * room : held
    })
  }

  /** What is held by some, and what else one of them could hold. */
  interface Beside {
    readonly ids: ReadonlyArray<string>
    readonly turns: ReadonlyArray<number>
  }
  const beside = (words: ReadonlyArray<string>): Beside => ({
    ids: Array.map(Array.dedupe(Array.filter(words, is_id)), String.slice(1)),
    turns: Array.sort(Array.map(Array.dedupe(Array.filter(words, is_turn)), rank), Order.Number),
  })
  const could = (word: string, { ids: had, turns }: Beside): ReadonlyArray<string> =>
    is_id(word)
      ? Array.map([...had, ...Array.take(Array.difference(ids, had), 1)], (id) => `#${id}`)
      : Array.map(places(turns), (turn) => `~${turn}`)
  const holds = (word: string) => is_id(word) || is_turn(word)
  /** The same, holding these. */
  const holding = <A>(type: Type<A>, one: A, held: ReadonlyArray<string>): A => {
    let i = 0
    return type.copy(one, (is, mark) => {
      if (mark !== '#' && mark !== '~') return is
      const word = held[i++] ?? ''
      return mark === '#' ? String.slice(1)(word) : rank(word)
    })
  }
  const kinds = event.all({ ids: ['a'], turns: [1] }, 5_000)
  const happens = new Map<string, ReadonlyArray<E>>()
  /** Every event there is, for a state that holds these. */
  const events = (here: ReadonlyArray<string>) => {
    const name = lines(Array.sort(Array.dedupe(Array.filter(here, holds)), Order.String))
    const known = happens.get(name)
    if (known !== undefined) return known
    const all: Array<E> = []
    for (const e of kinds) {
      let some: ReadonlyArray<ReadonlyArray<string>> = [[]]
      for (const word of Array.filter(event.words(e), holds)) {
        some = Array.flatMap(some, (held) =>
          Array.map(could(word, beside([...here, ...held])), (one) => [...held, one]),
        )
        if (some.length > 20_000) refuse('an event can be more than 20000 things: too much at once')
      }
      for (const held of some) all.push(holding(event, e, held))
    }
    happens.set(name, all)
    return all
  }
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
  const words = once((s: S) => state.words(s))
  const written = once(state.write)
  /** With what can not be looked into. */
  const [hidden, hides] = [
    once((s: S) => state.copy(s, sealed)),
    once((e: E) => event.copy(e, sealed)),
  ]
  const [still, stops] = [
    once((s: S) => state.copy(s, stopped)),
    once((e: E) => event.copy(e, stopped)),
  ]
  /** With other times in it. */
  const later = once((e: E) => event.copy(e, (held, mark) => (mark === '@' ? 1 : held)))
  const ask = (s: S, e: E, ms: number, each: Each) => {
    const jobs: Array<J> = []
    const plus = (time: Time) => typed(is_due, each(number_of(at(ms + ms_of(time))), '@', ''))
    return { to: m.on(s, e, { plus }, jobs), jobs }
  }
  /** What it becomes, and what it owes for that. */
  const says = ({ to, jobs }: { readonly to: S; readonly jobs: ReadonlyArray<J> }) => [
    ...state.words(to),
    ...Array.flatMap(jobs, (one) => ['+', ...job.words(one)]),
  ]
  /**
   * Asked with what can not be looked into, again a minute later with other times in the event, and when all times are one:
   * it has to say the same.
   */
  const move = (from: S, e: E): Answer<S, E, J> => {
    const one = ask(hidden(from), hides(e), 0, sealed)
    const again = ask(from, later(e), 60_000, Sealed.open)
    const [on, is] = [event.words(e), says(one)]
    const then = lines(is)
    if (then !== lines(says(again)) || then !== lines(says(ask(still(from), stops(e), 0, stopped))))
      refuse(`on ${said(on)} ${said(words(from))} says something else when it is asked again`)
    const to = state.copy(one.to, Sealed.open)
    const jobs = Array.map(one.jobs, (each) => job.copy(each, Sealed.open))
    const moves = lines(words(from)) !== lines(state.words(to))
    const nothing = !moves && jobs.length === 0 && state.write(again.to) === written(from)
    return { from, e, to, jobs, nothing, moves, on, says: is, then }
  }
  /** Whether an id or a turn in the event makes no difference: with any other in its place it goes the same way. */
  const for_any = ({ from, e, on, then }: Answer<S, E, J>) => {
    const held = Array.filter(on, holds)
    const near = beside([...words(from), ...held])
    return Array.some(held, (word, i) =>
      Array.every(could(word, near), (other) => {
        const instead = holding(
          event,
          e,
          Array.map(held, (was, at) => (at === i ? other : was)),
        )
        return lines(says(ask(hidden(from), event.copy(instead, sealed), 0, sealed))) === then
      }),
    )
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
    const here = said(words(s))
    comes_back(state, s, here)
    // It is `now`, and stays so: all that has come by then has to come to an end.
    for (const [now] of due(s)) {
      const been = new Set<string>()
      come_to(m, s, number_of(now), (at, e) => {
        if (been.has(state.write(at)))
          refuse(`${here}: when its time comes it comes again at once, for ever`)
        been.add(state.write(at))
        return state.copy(ask(at, e, number_of(now), Sealed.open).to, Sealed.open)
      })
    }
    const all = Array.map(events(words(s)), (e) => move(s, e))
    for (const one of all) {
      const to = state.words(one.to)
      const on = `${here} on ${said(one.on)} -> ${said(to)}`
      for (const [law, breaks] of laws) if (breaks(one)) refuse(`it breaks ${law}: ${on}`)
      if (due(one.to).length !== Array.filter(to, (word) => word === '@due').length)
        refuse(`it holds a time that never comes: ${on}`)
      for (const each of one.jobs) comes_back(job, each, `the job ${said(job.words(each))}`)
      if (one.moves && for_any(one))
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
    if (m.ends?.(s) !== true && !Array.some(all, ({ moves }) => moves))
      refuse(`nothing leaves ${here}: say so in \`ends\`, or let something`)
    return all
  }

  /** Every state, right or wrong, with as many ids and turns as there is room for. */
  const mistaken = () => {
    // The places of those that are there, then the first between them, and the first beside those.
    const turns = Array.filter(
      Array.dedupe(
        Array.flatMap([room, room / 2, room / 4], (step) =>
          Array.makeBy(top / step - 1, (i) => (i + 1) * step),
        ),
      ),
      Number.isInteger,
    )
    const fewer = (most: number): Tried => ({
      ids: Array.take(ids, most),
      turns: Array.take(turns, most),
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
  for (const e of events([]))
    if (!heard.has(event.kind(e))) refuse(`no state answers ${said(event.words(e))}`)
  const met = new Set<Shape>()
  for (const s of states) state.words(s, (one) => met.add(one))
  for (const one of state.cases) if (!met.has(one)) refuse(`nothing leads to ${one.name}`)
  const asked = new Set<Shape>()
  for (const { jobs } of all) for (const one of jobs) job.words(one, (is) => asked.add(is))
  for (const one of job.cases) if (!asked.has(one)) refuse(`nothing asks for ${one.name}`)
  // Some single mistake has to break it: another state than the one it goes to, the jobs of another move, one forgotten, or
  // one that names another.
  const another = (word: string) =>
    is_id(word)
      ? Array.take(
          Array.filter(
            Array.map(ids, (id) => `#${id}`),
            (id) => id !== word,
          ),
          1,
        )
      : Array.map([room / 2, room, top - room / 2], (turn) => `~${turn}`)
  const misnamed = (jobs: ReadonlyArray<J>) =>
    Array.flatMap(jobs, (one, at) => {
      const held = Array.filter(job.words(one), holds)
      return Array.flatMap(held, (word, i) =>
        Array.map(another(word), (other) => {
          const instead = Array.map(held, (was, n) => (n === i ? other : was))
          return Array.map(jobs, (same, n) => (n === at ? holding(job, one, instead) : same))
        }),
      )
    })
  const owes = (jobs: ReadonlyArray<J>) =>
    lines(Array.flatMap(jobs, (one) => ['+', ...job.words(one)]))
  const owing = new Map(
    Array.flatMap(all, ({ jobs }) =>
      Array.map(
        [jobs, ...Array.map(jobs, (_, at) => Array.remove(jobs, at)), ...misnamed(jobs)],
        (some) => [owes(some), some] as const,
      ),
    ),
  )
  const case_of = (of: ReadonlyArray<string>) => lines(Array.filter(of, (word) => !holds(word)))
  // The few lists of jobs first: what only they can break is not tried with every state there could be.
  const owed_by_some = [...owing.values()]
  const others = by_turns(mistaken(), (to) => case_of(state.words(to)))
  const tried = by_turns(all, ({ from, on }) => case_of([...words(from), 'on', ...on]))
  for (const [law, breaks] of laws)
    if (
      !some_pair(owed_by_some, tried, (jobs, { from, e, to }) => breaks({ from, e, to, jobs })) &&
      !some_pair(others, tried, (to, { from, e, jobs }) => breaks({ from, e, to, jobs }))
    )
      refuse(`nothing could break ${law}: it says nothing`)
  const line = (one: Answer<S, E, J>) =>
    said(renamed([...words(one.from), 'on', ...one.on, '->', ...one.says]))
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
