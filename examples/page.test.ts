import { expect, it } from '@effect/vitest'
import * as Effect from 'effect/Effect'
import { rolldown } from 'rolldown'

/** What a page would load of it, once it is released. */
const bundled = (code: string) =>
  // @effect-diagnostics-next-line asyncFunction:off It is the bundler's own way.
  Effect.promise(async () => {
    const page = { name: 'page', load: (id: string) => (id === 'page' ? code : null) }
    const built = await rolldown({
      input: 'page',
      platform: 'browser',
      transform: { define: { 'process.env.NODE_ENV': '"production"' } },
      plugins: [{ ...page, resolveId: (id) => (id === 'page' ? id : null) }],
    })
    const { output } = await built.generate({ minify: true })
    return output[0].code
  })
const SRC = `${import.meta.dirname}/../src`

it.effect('the proof is left out of what is released', () =>
  Effect.gen(function* () {
    const order = `${import.meta.dirname}/order.ts`
    const all = yield* bundled(
      `import * as machine from '${SRC}/index.ts'; import { order } from '${order}'; globalThis.x = machine.live(order, () => {})`,
    )
    expect(all).toContain('OnItsWay')
    expect(all).not.toContain('whichever id')
  }),
)
it.effect('without Effect it is small', () =>
  Effect.gen(function* () {
    const all = yield* bundled(`import { live } from '${SRC}/Live.ts'; globalThis.x = live`)
    expect(all.length).toBeLessThan(2_500)
  }),
)
