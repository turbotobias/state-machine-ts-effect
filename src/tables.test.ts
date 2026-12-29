import { SqliteClient } from '@effect/sql-sqlite-node'
import { expect, it } from '@effect/vitest'
import * as Array from 'effect/Array'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as SqlClient from 'effect/sql/SqlClient'
import { NodeFileSystem } from '@effect/platform-node'

import * as no from './index.ts'

/** What the store says to each of these, in order. */
const play = Effect.fnUntraced(function* (seed: number) {
  const rows = yield* no.Rows
  let at = seed
  const pick = (n: number) => {
    at = (at * 48_271) % 2_147_483_647
    return Math.floor(at / 1_000) % n
  }
  const both = <A, B>(m: Effect.Effect<A, no.Down>, other: Effect.Effect<B, no.Down>) =>
    Effect.all([m, other], { concurrency: 1 })
  const ask = (i: number): Effect.Effect<unknown, no.Down> => {
    const id = pick(2) === 0 ? 'X' : 'Y'
    const call = pick(8)
    if (call === 0) return rows.read('m', id)
    if (call === 1) return both(rows.late('m', 9), rows.late('other', 9))
    if (call === 2) return rows.done('m', 1 + pick(2))
    if (call < 5) return both(rows.take('m', pick(2) * 60, 60), rows.take('other', 60, 90))
    const was = pick(4) === 0 ? Option.none() : Option.some(pick(6))
    const due = pick(2) === 0 ? Option.some(id === 'X' ? 9 : 3) : Option.none()
    const jobs = pick(2) === 0 ? ['one', `two ${id}`] : []
    return rows.save('m', id, was, { text: `it's ${i} "${id}" ü`, due, jobs })
  }
  const out: Array<unknown> = []
  for (let i = 0; i < 40; i++) {
    const said = yield* ask(i)
    out.push(said)
  }
  return out
})
const sqlite = (filename: string) =>
  no.Tables(['m', 'other']).pipe(Layer.provideMerge(SqliteClient.layer({ filename })))

/** That this gives that. */
const gives = <A, X, R>(what: Effect.Effect<A, X, R>, wanted: unknown) =>
  Effect.map(what, (got) => expect(got).toEqual(wanted))

it.effect('the tables say what the rows in memory say, whatever is asked in whatever order', () =>
  Effect.gen(function* () {
    const seen: Array<unknown> = []
    for (const seed of Array.range(1, 120)) {
      const wanted = yield* Effect.provide(play(seed * 7), no.InMemory)
      yield* gives(Effect.provide(play(seed * 7), sqlite(':memory:')), wanted)
      seen.push(...wanted)
    }
    // It was a real conversation: many different answers.
    expect(Array.dedupe(seen).length).toBeGreaterThan(100)
  }),
)

it.effect('what is on the disk is there for the next program', () =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem
    const dir = yield* files.makeTempDirectoryScoped()
    const next = { text: 'first', due: Option.some(5), jobs: ['a job'] }
    yield* Effect.gen(function* () {
      const [rows, sql] = [yield* no.Rows, yield* SqlClient.SqlClient]
      yield* gives(rows.save('m', 'x', Option.none(), next), true)
      yield* gives(sql`pragma synchronous`, [{ synchronous: 2 }])
      yield* gives(sql`pragma fullfsync`, [{ fullfsync: 1 }])
    }).pipe(Effect.provide(sqlite(`${dir}/rows.db`)))
    yield* Effect.gen(function* () {
      const rows = yield* no.Rows
      yield* gives(rows.read('m', 'x'), Option.some({ revision: 0, text: 'first' }))
      yield* gives(rows.late('m', 5), ['x'])
      yield* gives(rows.take('m', 0, 60), Option.some({ n: 1, id: 'x', job: 'a job' }))
      yield* gives(rows.take('m', 59, 119), Option.none())
    }).pipe(Effect.provide(sqlite(`${dir}/rows.db`)))
  }).pipe(Effect.provide(NodeFileSystem.layer)),
)
