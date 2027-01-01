/** Alchemy's own deploys, in a cloud that is pretended: the site never searches what is not there. */
import * as Cloudflare from '@alchemy.run/cloudflare'
import { expect, it } from '@effect/vitest'
import * as Alchemy from 'alchemy'
import * as Alchemist from 'alchemy/Alchemist'
import * as Provider from 'alchemy/Provider'
import { inMemoryState } from 'alchemy/State'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as TestClock from 'effect/testing/TestClock'
import { DatabaseSync } from 'node:sqlite'

import * as machine from '../src/index.ts'
import { holds, swaps, tick } from './cloud.ts'
import type { Swap } from './swap.ts'

/** A cloud, what was done there, and how to deploy to it. */
const pretended = () => {
  const did: Array<string> = []
  const there = new Set<string>()
  const index = {
    dimensions: undefined,
    metric: undefined,
    description: undefined,
    accountId: '',
    createdOn: undefined,
    modifiedOn: undefined,
  }
  const worker = {
    workerId: 'Site',
    workerName: 'Site',
    namespace: undefined,
    logpush: undefined,
    url: undefined,
    urls: [],
    domain: undefined,
    tags: undefined,
    durableObjectNamespaces: {},
    accountId: '',
    routes: [],
    crons: [],
  }
  let searches = ''
  const sees = (what: string) => {
    did.push(what)
    if (searches !== '') expect([what, there.has(searches)]).toEqual([what, true])
  }
  const indexes = Provider.succeed(Cloudflare.Vectorize.Index, {
    reconcile: ({ id }) =>
      Effect.sync(() => {
        there.add(id)
        sees(`make ${id}`)
        return { ...index, indexName: id }
      }),
    delete: ({ id }) =>
      Effect.sync(() => {
        there.delete(id)
        sees(`delete ${id}`)
      }),
  })
  const workers = Provider.effect(
    Cloudflare.Worker,
    Effect.succeed(
      Cloudflare.Worker.Provider.of({
        reconcile: ({ bindings }) =>
          Effect.sync(() => {
            for (const { data } of bindings)
              for (const one of data.bindings ?? [])
                if (one.type === 'vectorize') searches = one.indexName
            sees(`search ${searches}`)
            return worker
          }),
        delete: () => Effect.void,
        list: () => Effect.succeed([]),
      }),
    ),
  )
  const both = Provider.collection([Cloudflare.Vectorize.Index, Cloudflare.Worker])
  const providers = Layer.effect(Cloudflare.Providers, both).pipe(Layer.provide([indexes, workers]))
  const state = inMemoryState()
  const deploy = Effect.fnUntraced(function* (s: Swap) {
    const stack = Alchemy.Stack('shop', { providers, state }, holds(s))
    const plan = yield* Alchemist.plan({ operation: 'deploy', stack, stage: 'live' })
    yield* Alchemist.apply(plan)
  }, Effect.scoped)
  return { did, deploy }
}
const here = () => Layer.merge(machine.sqlite(new DatabaseSync(':memory:')), Alchemist.layer())

/** A site that searches the small one, and what is done there from now on. */
const started = Effect.gen(function* () {
  const { did, deploy } = pretended()
  yield* deploy({ _tag: 'Old' })
  did.length = 0
  yield* swaps.create('search')
  yield* swaps.send('search', { _tag: 'Start' })
  return { did, deploy }
})

it.effect('the new one is filled and tried for a day, and then the old one goes', () =>
  Effect.gen(function* () {
    const { did, deploy } = yield* started
    yield* tick(deploy, Effect.void)
    yield* TestClock.adjust('23 hours')
    yield* tick(deploy, Effect.void)
    expect(did).toEqual(['make Large', 'search Large'])
    yield* TestClock.adjust('1 hour')
    yield* tick(deploy, Effect.void)
    expect(did).toEqual(['make Large', 'search Large', 'delete Small'])
  }).pipe(Effect.provide(here())),
)
it.effect('one that is bad goes, and the old one is searched again', () =>
  Effect.gen(function* () {
    const { did, deploy } = yield* started
    yield* tick(deploy, Effect.void)
    yield* swaps.send('search', { _tag: 'Bad' })
    yield* tick(deploy, Effect.void)
    expect(did).toEqual(['make Large', 'search Large', 'search Small', 'delete Large'])
  }).pipe(Effect.provide(here())),
)
it.effect('one that can not be filled in an hour is never searched', () =>
  Effect.gen(function* () {
    const { did, deploy } = yield* started
    const full = Effect.fail('no room')
    expect((yield* Effect.flip(tick(deploy, full)))._tag).toBe('Undone')
    yield* TestClock.adjust('1 hour')
    yield* tick(deploy, full)
    expect(did).toEqual(['make Large', 'delete Large'])
  }).pipe(Effect.provide(here())),
)
