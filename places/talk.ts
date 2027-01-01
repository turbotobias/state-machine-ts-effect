/** The same questions to every place that keeps rows, and what each has to say. */
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Number from 'effect/Number'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Schema from 'effect/Schema'
import * as String from 'effect/String'

import { kept, Rows, Table } from '../src/Rows.ts'

interface Row {
  readonly row: string
  readonly due: Option.Option<number>
  readonly id: string
  readonly revision: number
}
/** What a table should be: the same in memory, written another way. */
const model = () => {
  let rows: ReadonlyArray<Row> = []
  let jobs: ReadonlyArray<{ n: number; id: string; job: string; at: number }> = []
  let last = 0
  const find = (id: string) => Array.findFirst(rows, (row) => row.id === id)
  const first = <A>(all: ReadonlyArray<A>, order: Order.Order<A>) =>
    Array.head(Array.sort(all, order))
  return {
    read: (id: string) =>
      Effect.sync(() => Option.map(find(id), ({ revision, row }) => ({ revision, row }))),
    save: (
      id: string,
      was: Option.Option<number>,
      row: string,
      due: Option.Option<number>,
      owed: ReadonlyArray<string>,
      did: Option.Option<number>,
    ) =>
      Effect.sync(() => {
        const there = Option.map(find(id), ({ revision }) => revision)
        if (Option.getOrUndefined(there) !== Option.getOrUndefined(was)) return false
        const revision = Option.match(was, { onNone: () => 0, onSome: (n) => n + 1 })
        rows = [...Array.filter(rows, (row) => row.id !== id), { id, revision, row, due }]
        jobs = [...jobs, ...Array.map(owed, (job) => ({ n: ++last, id, job, at: 0 }))]
        jobs = Array.filter(jobs, ({ n }) => n !== Option.getOrUndefined(did))
        return true
      }),
    late: (now: number, again: number) =>
      Effect.sync(() => {
        const come = Array.flatMap(rows, ({ id, due }) =>
          Option.isSome(due) && due.value <= now ? [{ id, at: due.value }] : [],
        )
        const one = first(come, Order.Struct({ at: Number.Order, id: Order.String }))
        const id = Option.getOrUndefined(one)?.id
        rows = Array.map(rows, (row) => (row.id === id ? { ...row, due: Option.some(again) } : row))
        return Option.map(one, (row) => ({ id: row.id }))
      }),
    take: (now: number, again: number) =>
      Effect.sync(() => {
        const come = Array.filter(jobs, ({ at }) => at <= now)
        const one = first(come, Order.Struct({ at: Number.Order, n: Number.Order }))
        const taken = Option.getOrUndefined(one)?.n
        jobs = Array.map(jobs, (job) => (job.n === taken ? { ...job, at: again } : job))
        return Option.map(one, ({ n, id, job }) => ({ n, id, job }))
      }),
    done: (n: number) =>
      Effect.sync(() => {
        jobs = Array.filter(jobs, (job) => job.n !== n)
      }),
  }
}

/** What two tables say to forty questions, in words. */
const play = <X, R>(seed: number, one: Asked<X, R>, other: Asked<X, R>) => {
  let at = seed
  const pick = (n: number) => {
    at = (at * 48_271) % 2_147_483_647
    return Math.floor(at / 1_000) % n
  }
  const ask = (i: number): ReadonlyArray<Effect.Effect<unknown, X, R>> => {
    const [id, call] = [pick(2) === 0 ? 'X' : 'Y', pick(9)]
    if (call === 0) return [one.read(id)]
    if (call === 1) return [one.late(9, 12), other.late(9, 12)]
    if (call === 2) return [Effect.asVoid(one.done(1 + pick(2)))]
    if (call < 5) return [one.take(pick(2) * 60, 60), other.take(60, 90)]
    const was = pick(4) === 0 ? Option.none() : Option.some(pick(6))
    const due = pick(2) === 0 ? Option.some(id === 'X' ? 9 : 3) : Option.none()
    const jobs = pick(2) === 0 ? ['one', `two ${id}`, 'three'] : []
    const did = pick(3) === 0 ? Option.some(1 + pick(2)) : Option.none()
    return [one.save(id, was, `it's ${i} "${id}" ü`, due, jobs, did)]
  }
  return Effect.forEach(Array.range(1, 40), (i) => Effect.all(ask(i), { concurrency: 1 }), {
    concurrency: 1,
  }).pipe(Effect.flatMap(Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))))
}
interface Asked<X, R> {
  readonly read: (id: string) => Effect.Effect<unknown, X, R>
  readonly save: (
    id: string,
    was: Option.Option<number>,
    row: string,
    due: Option.Option<number>,
    owed: ReadonlyArray<string>,
    did: Option.Option<number>,
  ) => Effect.Effect<unknown, X, R>
  readonly late: (now: number, again: number) => Effect.Effect<unknown, X, R>
  readonly take: (now: number, again: number) => Effect.Effect<unknown, X, R>
  readonly done: (n: number) => Effect.Effect<unknown, X, R>
}
export const wanted = (seed: number) => play(seed * 7, model(), model())
/** The same without the keys, which are another each time. One that is not as it was, or is of two jobs, is told. */
const without_keys = <A extends { readonly n: number; readonly key: string }, X, R>(
  is: Omit<Asked<X, R>, 'take'> & {
    readonly take: (now: number, again: number) => Effect.Effect<Option.Option<A>, X, R>
  },
  keys: Map<string, string>,
  name: string,
): Asked<X, R> => ({
  ...is,
  take: (now, again) =>
    Effect.map(
      is.take(now, again),
      Option.map(({ key, ...owed }) => {
        const whose = `${name} ${owed.n}`
        if ((keys.get(key) ?? whose) !== whose || !/^[0-9a-f]{32}$/.test(key)) return key
        const other = Array.some(
          Array.fromIterable(keys),
          ([its, job]) => job === whose && its !== key,
        )
        keys.set(key, whose)
        return other ? key : owed
      }),
    ),
})
/** In tables of its own, for they are not empty after. */
export const said = Effect.fnUntraced(function* (seed: number) {
  const name = Table.make(`m${String.repeat(seed)('_a')}`)
  const one = yield* kept(name)
  const other = yield* kept(Table.make(`${name}_other`))
  const keys = new Map<string, string>()
  const all = yield* play(
    seed * 7,
    without_keys(one, keys, 'one'),
    without_keys(other, keys, 'other'),
  )
  // Half of it can not be done, so nothing of it is.
  const { run } = yield* Rows
  const row = `insert into ${name}_rows (id, revision, row) values ('Z', 0, 'half')`
  const half = Array.map([row, 'select nonsense'], (sql) => [sql] as const)
  yield* Effect.ignore(run(name, half))
  const left = yield* one.read('Z')
  return Option.isNone(left) ? all : 'half of it was kept'
})
