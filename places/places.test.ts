/** Every place that can keep rows, as it really is: SQLite on a disk, and Cloudflare's own runtime. */
import { NodeFileSystem } from '@effect/platform-node'
import { expect, it, layer } from '@effect/vitest'
import * as Array from 'effect/Array'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Layer from 'effect/Layer'
import * as Option from 'effect/Option'
import * as Schedule from 'effect/Schedule'
import * as String from 'effect/String'
import { Miniflare } from 'miniflare'
import { DatabaseSync } from 'node:sqlite'
import { rolldown } from 'rolldown'

import * as machine from '../src/index.ts'
import { kept, Table } from '../src/Rows.ts'
import { said, wanted } from './talk.ts'

// @effect-diagnostics-next-line asyncFunction:off It is the bundler's own way.
const build = Effect.promise(async () => {
  const built = await rolldown({ input: `${import.meta.dirname}/worker.ts`, platform: 'browser' })
  const { output } = await built.generate({ format: 'esm' })
  return output[0].code
})
/** What it says, there. */
type Say = (path: string) => Effect.Effect<string>
/** The Worker, with what it keeps in `folder`. */
const started = (folder: string) =>
  Effect.flatMap(build, (contents) =>
    Effect.acquireRelease(
      Effect.sync(
        () =>
          new Miniflare({
            cf: false,
            resourcePersistencePath: folder,
            workers: [
              {
                config: {
                  name: 'shop',
                  compatibilityDate: '2026-08-01',
                  manifest: {
                    mainModule: 'index.mjs',
                    modules: { 'index.mjs': { type: 'esm', contents } },
                  },
                  exports: { Shop: { type: 'durable-object', storage: 'sqlite' } },
                  env: {
                    DB: { type: 'd1', id: 'rows' },
                    SHOP: { type: 'durable-object', worker: 'shop', exportName: 'Shop' },
                  },
                },
              },
            ],
          }),
      ),
      (runs) => Effect.promise(() => runs.dispose()),
    ),
  ).pipe(
    Effect.map(
      (runs): Say =>
        (path) =>
          Effect.promise(() => runs.dispatchFetch(`http://shop${path}`)).pipe(
            Effect.flatMap((answer) => Effect.promise(() => answer.text())),
          ),
    ),
  )
const Folder = Effect.flatMap(FileSystem.FileSystem, (files) => files.makeTempDirectoryScoped())
class Cloudflare extends Context.Service<Cloudflare, { readonly say: Say }>()('Cloudflare') {
  static readonly layer = Folder.pipe(
    Effect.flatMap(started),
    Effect.map((say) => ({ say })),
    Layer.effect(Cloudflare),
    Layer.provide(NodeFileSystem.layer),
  )
}
/** Until it says so, and for five seconds at most. */
const until = (what: Effect.Effect<string>, wanted: string) =>
  what.pipe(
    Effect.repeat({
      schedule: Schedule.spaced('50 millis'),
      times: 100,
      until: String.includes(wanted),
    }),
    Effect.map((said) => expect(said).toContain(wanted)),
  )
/** That this gives that. */
const gives = <A, X, R>(what: Effect.Effect<A, X, R>, wanted: unknown) =>
  Effect.map(what, (got) => expect(got).toEqual(wanted))
const all = { concurrency: 'unbounded' } as const
const in_turn = { concurrency: 1 } as const

it.effect('SQLite says what it has to, whatever is asked in whatever order', () =>
  Effect.gen(function* () {
    const answers = yield* Effect.forEach(
      Array.range(1, 120),
      (seed) =>
        Effect.gen(function* () {
          const [is, was] = [yield* said(seed), yield* wanted(seed)]
          expect(is).toBe(was)
          return is
        }).pipe(Effect.provide(machine.sqlite(new DatabaseSync(':memory:')))),
      in_turn,
    )
    // They were real conversations.
    expect(Array.dedupe(answers).length).toBe(120)
  }),
)

it.effect('what is on the disk is there for the next program', () =>
  Effect.gen(function* () {
    const file = `${yield* Folder}/rows.db`
    const db = new DatabaseSync(file)
    yield* Effect.gen(function* () {
      const { save } = yield* kept(Table.make('m'))
      yield* gives(
        save('x', Option.none(), 'first', Option.some(5), ['a job'], Option.none()),
        true,
      )
    }).pipe(Effect.provide(machine.sqlite(db)))
    expect({ ...db.prepare('pragma synchronous').get() }).toEqual({ synchronous: 2 })
    expect({ ...db.prepare('pragma fullfsync').get() }).toEqual({ fullfsync: 1 })
    yield* Effect.gen(function* () {
      const { read, late, take } = yield* kept(Table.make('m'))
      yield* gives(read('x'), Option.some({ revision: 0, row: 'first' }))
      yield* gives(late(5, 60), Option.some({ id: 'x' }))
      const owed = yield* take(0, 60)
      expect(Option.getOrThrow(owed)).toMatchObject({ n: 1, id: 'x', job: 'a job' })
      yield* gives(take(59, 119), Option.none())
      yield* gives(take(60, 120), owed)
    }).pipe(Effect.provide(machine.sqlite(new DatabaseSync(file))))
  }).pipe(Effect.provide(NodeFileSystem.layer)),
)

layer(Cloudflare.layer, { excludeTestServices: true, timeout: 30_000 })('in Cloudflare', (it) => {
  const talks = (where: string) =>
    Effect.gen(function* () {
      const { say } = yield* Cloudflare
      const talk = Effect.fnUntraced(function* (seed: number) {
        const was = yield* wanted(seed)
        yield* gives(say(`/talk?id=${seed}${where}`), was)
      })
      yield* Effect.forEach(Array.range(1, 25), talk, all)
    })
  it.effect('D1 says what it has to', () => talks(''))
  it.effect('a Durable Object says what it has to', () => talks('&shop=talk'))

  it.effect('many at once in D1: each is sold once, and nothing is owed', () =>
    Effect.gen(function* () {
      const { say } = yield* Cloudflare
      const ids = ['a', 'b', 'c']
      const buys = Array.flatMap(ids, (id) => Array.replicate(say(`/buy?id=${id}`), 4))
      yield* gives(Effect.all(buys, all), Array.replicate('Held', 12))
      const ticks = Effect.all(Array.replicate(say('/tick'), 4), all)
      yield* gives(ticks, Array.replicate('ticked', 4))
      const seats = Effect.forEach(ids, (id) => say(`/seat?id=${id}`), in_turn)
      yield* gives(seats, ['Sold', 'Sold', 'Sold'])
    }),
  )
  it.effect('a Durable Object wakes itself for its jobs', () =>
    Effect.gen(function* () {
      const { say } = yield* Cloudflare
      yield* say('/buy?id=a&shop=jobs')
      yield* until(say('/seat?id=a&shop=jobs'), 'Sold')
    }),
  )
  it.effect('and for what comes first, when two are told at the same moment', () =>
    Effect.gen(function* () {
      const { say } = yield* Cloudflare
      yield* gives(say('/both?id=a&shop=both'), 'Set')
      yield* until(say('/peek?shop=both'), 'Rung')
    }),
  )
})

it.live('when the whole Worker stops, the next one goes on', () =>
  Effect.gen(function* () {
    const folder = yield* Folder
    const first = Effect.gen(function* () {
      const say = yield* started(folder)
      yield* say('/buy?id=a')
      yield* say('/set?id=a&shop=x')
      yield* until(say('/peek?shop=x'), 'Set')
    })
    yield* Effect.scoped(first)
    const say = yield* started(folder)
    yield* say('/tick')
    yield* gives(say('/seat?id=a'), 'Sold')
    yield* until(say('/peek?shop=x'), 'Rung')
  }).pipe(Effect.provide(NodeFileSystem.layer)),
)
