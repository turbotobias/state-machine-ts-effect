/** Rows in SQLite: `orders_rows` and `orders_jobs`, for a machine that is saved in `orders`. */
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'
import * as SqlClient from 'effect/sql/SqlClient'
import * as SqlSchema from 'effect/sql/SqlSchema'

import { Down, Rows } from './Rows.ts'

const Read = Schema.Struct({ revision: Schema.Int, text: Schema.String })
const Take = Schema.Struct({ n: Schema.Int, id: Schema.String, job: Schema.String })
const Late = Schema.Struct({ id: Schema.String })

/** `Layer.provide(Tables(['orders']), SqliteClient.layer({ filename }))`. Makes the tables that are not there. */
export const Tables = (names: ReadonlyArray<string>) =>
  Layer.effect(
    Rows,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const rows = (table: string) => sql(`${table}_rows`)
      const jobs = (table: string) => sql(`${table}_jobs`)
      const down = (table: string) =>
        Effect.mapError((cause: unknown) => Down.make({ table, cause }))
      // On the disk before it answers. SQLite has one connection here, so once is enough.
      yield* sql`pragma synchronous = full`
      yield* sql`pragma fullfsync = on`
      for (const name of names) {
        yield* sql`create table if not exists ${rows(name)} (id text primary key not null, revision integer not null, row text not null, due integer)`
        yield* sql`create index if not exists ${sql(`${name}_rows_due`)} on ${rows(name)} (due) where due is not null`
        yield* sql`create table if not exists ${jobs(name)} (n integer primary key autoincrement, id text not null, job text not null, at integer not null default 0)`
        yield* sql`create index if not exists ${sql(`${name}_jobs_at`)} on ${jobs(name)} (at, n)`
      }
      return Rows.of({
        read: (table, id) =>
          SqlSchema.findOneOption({
            Request: Schema.String,
            Result: Read,
            execute: (one) =>
              sql`select revision, row as text from ${rows(table)} where id = ${one}`,
          })(id).pipe(down(table)),
        /** The row and its jobs, or neither. */
        save: (table, id, was, { text, due, jobs: owed }) =>
          Effect.gen(function* () {
            const until = Option.getOrNull(due)
            const saved = yield* Option.match(was, {
              onNone: () =>
                sql`insert into ${rows(table)} (id, revision, row, due) values (${id}, 0, ${text}, ${until}) on conflict do nothing returning id`,
              onSome: (revision) =>
                sql`update ${rows(table)} set revision = revision + 1, row = ${text}, due = ${until} where id = ${id} and revision = ${revision} returning id`,
            })
            if (saved.length === 0) return false
            for (const job of owed)
              yield* sql`insert into ${jobs(table)} (id, job) values (${id}, ${job})`
            return true
          }).pipe(sql.withTransaction, down(table)),
        late: (table, now) =>
          SqlSchema.findAll({
            Request: Schema.Int,
            Result: Late,
            execute: (time) =>
              sql`select id from ${rows(table)} where due <= ${time} order by due, id`,
          })(now).pipe(Effect.map(Array.map(({ id }) => id)), down(table)),
        take: (table, now, again) =>
          SqlSchema.findOneOption({
            Request: Schema.Struct({ now: Schema.Int, again: Schema.Int }),
            Result: Take,
            execute: (time) =>
              sql`update ${jobs(table)} set at = ${time.again} where n = (select n from ${jobs(table)} where at <= ${time.now} order by at, n limit 1) returning n, id, job`,
          })({ now, again }).pipe(down(table)),
        done: (table, n) =>
          sql`delete from ${jobs(table)} where n = ${n}`.pipe(Effect.asVoid, down(table)),
      })
    }),
  )
