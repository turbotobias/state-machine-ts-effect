/** Saving: a row for each, and the jobs it still owes, kept in the same breath. In any SQLite, wherever it is. */
import * as Array from 'effect/Array'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

import { refuse } from './Machine.ts'

/** It was not reached, or its answer was lost. Look before you tell it again: it may have been saved. */
export class Down extends Schema.TaggedError<Down, { readonly brand: unique symbol }>()('Down', {
  cause: Schema.Defect(),
}) {}

/** Only these letters are ever a part of a statement. Everything else is bound. */
export const Table = Schema.String.check(Schema.isPattern(/^[a-z_]+$/)).pipe(Schema.brand('Table'))
export type Table = typeof Table.Type
export const table_of = (name: string): Table =>
  Schema.is(Table)(name) ? name : refuse(`a table is named with a to z and _, and not ${name}`)
type Value = string | number | null
type Ask = readonly [sql: string, ...values: ReadonlyArray<Value>]
type Said = ReadonlyArray<ReadonlyArray<unknown>>
/** Runs all of them in one transaction, in order, and gives the rows of each. They are all about that table. */
type Run = (table: Table, all: ReadonlyArray<Ask>) => Effect.Effect<Said, Down>
/** Where rows are. */
export class Rows extends Context.Service<Rows, { readonly run: Run }>()(
  'typescript-machine/Rows',
) {}

/** All that is ever said to a database. */
const sql_of = (t: Table) => ({
  tables: [
    [
      `create table if not exists ${t}_rows (id text primary key not null, revision integer not null, row text not null, due integer)`,
    ],
    [`create index if not exists ${t}_rows_due on ${t}_rows (due) where due is not null`],
    [
      `create table if not exists ${t}_jobs (n integer primary key autoincrement, key text not null default (lower(hex(randomblob(16)))), id text not null, job text not null, at integer not null default 0)`,
    ],
    [`create index if not exists ${t}_jobs_at on ${t}_jobs (at, n)`],
  ] as const,
  next: `select max(min(at), 1) as at from (select min(due) as at from ${t}_rows union all select min(at) from ${t}_jobs)`,
  read: `select revision, row from ${t}_rows where id = ?1`,
  create: `insert into ${t}_rows (id, row, due, revision) values (?1, ?2, ?3, 0) on conflict do nothing returning id`,
  move: `update ${t}_rows set row = ?2, due = ?3, revision = revision + 1 where id = ?1 and revision = ?4 returning id`,
  // It goes in only when the one before it did, and the first only with the row.
  owe: `insert into ${t}_jobs (id, job) select ?1, ?2 where changes() > 0`,
  late: `update ${t}_rows set due = ?2 where id = (select id from ${t}_rows where due <= ?1 order by due, id limit 1) returning id`,
  take: `update ${t}_jobs set at = ?2 where n = (select n from ${t}_jobs where at <= ?1 order by at, n limit 1) returning n, key, id, job`,
  done: `delete from ${t}_jobs where n = ?1`,
  // With its answer, or not at all.
  answered: `delete from ${t}_jobs where n = ?1 and changes() > 0`,
})
const rows = (run: Run) => Layer.succeed(Rows, { run })
const down = (cause: unknown) => Down.make({ cause })

/** SQLite in the program itself, of Node or of Bun: `sqlite(new DatabaseSync('rows.db'))`, or `':memory:'` in a test. */
export const sqlite = (db: {
  readonly exec: (sql: string) => unknown
  readonly prepare: (sql: string) => {
    readonly all: (...values: Array<Value>) => ReadonlyArray<unknown>
  }
}) => {
  // It waits for its turn, and is on the disk before it answers.
  db.exec('pragma busy_timeout = 20000; pragma synchronous = full; pragma fullfsync = on')
  return rows((_, all) =>
    Effect.try({
      try: () => {
        db.exec('begin immediate')
        try {
          const said = Array.map(all, ([sql, ...values]) => db.prepare(sql).all(...values))
          db.exec('commit')
          return said
        } catch (cause) {
          db.exec('rollback')
          throw cause
        }
      },
      catch: down,
    }),
  )
}

/** Cloudflare's D1: `d1(env.DB)`. Call `tick` from a cron. */
export const d1 = <A>(db: {
  readonly prepare: (sql: string) => { readonly bind: (...values: Array<Value>) => A }
  readonly batch: (
    all: Array<A>,
  ) => Promise<ReadonlyArray<{ readonly results: ReadonlyArray<unknown> }>>
}) =>
  rows((_, all) =>
    Effect.tryPromise({
      try: () => db.batch(Array.map(all, ([sql, ...values]) => db.prepare(sql).bind(...values))),
      catch: down,
    }).pipe(Effect.map(Array.map(({ results }) => results))),
  )

const When = Schema.is(Schema.Struct({ at: Schema.Int }))
/**
 * A Durable Object: `durable(ctx.storage)`. It sets the alarm by itself, for whatever is due first, and never later than it
 * was. Call `tick` in `alarm()`, for each machine that is saved there.
 */
export const durable = (storage: {
  readonly sql: { readonly exec: (sql: string, ...values: Array<Value>) => Iterable<unknown> }
  readonly transaction: <A>(run: () => Promise<A>) => Promise<A>
  readonly getAlarm: () => Promise<number | null>
  readonly setAlarm: (at: number) => Promise<void>
}) =>
  rows((t, all) =>
    Effect.tryPromise({
      // The alarm is in the transaction too, and nobody else sets it meanwhile.
      try: () =>
        // @effect-diagnostics-next-line asyncFunction:off It is the storage that runs it, and undoes it when it fails.
        storage.transaction(async () => {
          const said = Array.map([...all, [sql_of(t).next] as const], ([sql, ...values]) =>
            Array.fromIterable(storage.sql.exec(sql, ...values)),
          )
          const due = said.pop()?.[0]
          const set = await storage.getAlarm()
          if (When(due) && (set === null || due.at < set)) await storage.setAlarm(due.at)
          return said
        }),
      catch: down,
    }),
  )

const Row = Schema.Struct({ revision: Schema.Int, row: Schema.String })
const Late = Schema.Struct({ id: Schema.String })
const Owed = Schema.Struct({
  n: Schema.Int,
  key: Schema.String,
  id: Schema.String,
  job: Schema.String,
})
/** What is kept of one machine. Each of these is one transaction. */
export const kept = Effect.fnUntraced(function* (t: Table) {
  const { tables, ...sql } = sql_of(t)
  const rows = yield* Rows
  /** First it makes the tables that are not there. */
  const run = (...all: ReadonlyArray<Ask>) =>
    Effect.map(rows.run(t, [...tables, ...all]), Array.drop(tables.length))
  const one = <A>(is: Schema.Codec<A, unknown>, ...ask: Ask) =>
    run(ask).pipe(
      Effect.flatMap(([found]) => Schema.decodeUnknownEffect(Schema.Array(is))(found)),
      Effect.mapBoth({
        onSuccess: Array.head,
        onFailure: (cause) => (Schema.is(Down)(cause) ? cause : down(cause)),
      }),
    )
  return {
    read: (id: string) => one(Row, sql.read, id),
    /**
     * Writes the row, adds the jobs, and takes away the one that this is the answer of, when the row is still as it was read:
     * none, or that revision. Says whether it did.
     */
    save: (
      id: string,
      was: Option.Option<number>,
      row: string,
      due: Option.Option<number>,
      jobs: ReadonlyArray<string>,
      did: Option.Option<number>,
    ) => {
      const values = [id, row, Option.getOrNull(due)] as const
      const first: Ask = Option.match(was, {
        onNone: () => [sql.create, ...values],
        onSome: (revision) => [sql.move, ...values, revision],
      })
      const owed = Array.map(jobs, (job) => [sql.owe, id, job] as const)
      const over = did.pipe(
        Option.map((n) => [sql.answered, n] as const),
        Option.toArray,
      )
      return Effect.map(run(first, ...owed, ...over), ([saved = []]) => saved.length > 0)
    },
    /** The row, and then the job, whose time came first. Nobody else gets it before `again`. */
    late: (now: number, again: number) => one(Late, sql.late, now, again),
    take: (now: number, again: number) => one(Owed, sql.take, now, again),
    done: (n: number) => run([sql.done, n]),
  }
})
