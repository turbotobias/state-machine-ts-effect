/** Rows in memory, for tests. */
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Number from 'effect/Number'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'

import { Rows } from './Rows.ts'
import type { Next, Owed, Row } from './Rows.ts'

interface Kept extends Row {
  readonly table: string
  readonly id: string
  readonly due: Option.Option<number>
}
interface Waiting extends Owed {
  readonly table: string
  readonly at: number
}
export class Memory {
  rows: ReadonlyArray<Kept> = []
  jobs: ReadonlyArray<Waiting> = []
  last = 0

  read(table: string, id: string): Option.Option<Kept> {
    return Array.findFirst(this.rows, (row) => row.table === table && row.id === id)
  }
  save(table: string, id: string, was: Option.Option<number>, { text, due, jobs }: Next): boolean {
    const there = this.read(table, id)
    if (Option.getOrUndefined(there)?.revision !== Option.getOrUndefined(was)) return false
    const revision = Option.match(was, { onNone: () => 0, onSome: (n) => n + 1 })
    const others = Array.filter(this.rows, (row) => row.table !== table || row.id !== id)
    this.rows = [...others, { table, id, revision, text, due }]
    this.jobs = [
      ...this.jobs,
      ...Array.map(jobs, (job) => ({ table, n: ++this.last, id, job, at: 0 })),
    ]
    return true
  }
  late(table: string, now: number): ReadonlyArray<string> {
    const all = Array.flatMap(this.rows, (row) =>
      Option.match(row.due, {
        onNone: () => [],
        onSome: (at) => (row.table === table && at <= now ? [{ at, id: row.id }] : []),
      }),
    )
    const first = Order.Struct({ at: Number.Order, id: Order.String })
    return Array.map(Array.sort(all, first), ({ id }) => id)
  }
  take(table: string, now: number, again: number): Option.Option<Owed> {
    const due = Array.filter(this.jobs, (job) => job.table === table && job.at <= now)
    const oldest = Array.head(Array.sort(due, Order.Struct({ at: Number.Order, n: Number.Order })))
    this.jobs = Array.map(this.jobs, (job) =>
      job === Option.getOrUndefined(oldest) ? { ...job, at: again } : job,
    )
    return Option.map(oldest, ({ n, id, job }) => ({ n, id, job }))
  }
  done(table: string, n: number): void {
    this.jobs = Array.filter(this.jobs, (job) => job.table !== table || job.n !== n)
  }
}

export const InMemory = Layer.sync(Rows, () => {
  const memory = new Memory()
  return Rows.of({
    read: (table, id) =>
      Effect.sync(() =>
        Option.map(memory.read(table, id), ({ revision, text }) => ({ revision, text })),
      ),
    save: (table, id, was, next) => Effect.sync(() => memory.save(table, id, was, next)),
    late: (table, now) => Effect.sync(() => memory.late(table, now)),
    take: (table, now, again) => Effect.sync(() => memory.take(table, now, again)),
    done: (table, n) => Effect.sync(() => memory.done(table, n)),
  })
})
