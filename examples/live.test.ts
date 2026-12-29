import { expect, it } from '@effect/vitest'
import * as Array from 'effect/Array'

import * as machine from '../src/index.ts'
import { order } from './order.ts'

const MINUTE = 60_000
/** A clock that goes when it is told, and rings what it was asked to. */
const clock = () => {
  let now = 0
  let behind = 0
  let asked: ReadonlyArray<{ readonly at: number; readonly run: () => void }> = []
  const waits: Array<number> = []
  const go = (ms: number) => {
    now += ms
    const come = Array.filter(asked, ({ at }) => at <= now)
    asked = Array.filter(asked, ({ at }) => at > now)
    for (const { run } of come) run()
  }
  const wait = (ms: number, run: () => void) => {
    waits.push(ms)
    const one = { at: now + ms, run }
    asked = [...asked, one]
    return () => void (asked = Array.filter(asked, (it) => it !== one))
  }
  const back = (ms: number) => void (behind += ms)
  return { hands: { now: () => now - behind, wait }, go, back, waits, set: () => asked.length }
}

it('one that a page shows wakes by itself, and says so', () => {
  const { hands, go, set } = clock()
  const seat = machine.live(order, () => {}, { hands })
  const seen: Array<string> = []
  const end = seat.subscribe(() => seen.push(seat.state.seat._tag))
  seat.hear({ _tag: 'Hold' })
  // It changes nothing, so nobody is told.
  seat.hear({ _tag: 'Hold' })
  go(15 * MINUTE)
  end()
  seat.hear({ _tag: 'Hold' })
  expect([seen, set()]).toEqual([['Held', 'Free'], 1])
})
it('it is stopped, and starts again', () => {
  const { hands, go, set } = clock()
  const seat = machine.live(order, () => {}, { hands })
  seat.hear({ _tag: 'Hold' })
  seat.stop()
  seat.hear({ _tag: 'Hold' })
  go(20 * MINUTE)
  expect([seat.state.seat._tag, set()]).toEqual(['Held', 0])
  seat.wake()
  expect(seat.state.seat._tag).toBe('Free')
})
it('jobs are done in the order they came', () => {
  const did: Array<string> = []
  const seat = machine.live(
    order,
    (job) => {
      if (job._tag === 'Ask') seat.hear({ _tag: 'Leave' })
      did.push(job._tag === 'Say' ? job.why : job._tag)
    },
    { hands: clock().hands },
  )
  seat.hear({ _tag: 'Hold' })
  seat.hear({ _tag: 'Pay', ask: machine.id('1') })
  expect(did).toEqual(['Ask', 'OnItsWay'])
})
it('a clock that is set back puts nothing off', () => {
  const { hands, go, back, waits } = clock()
  const seat = machine.live(order, () => {}, { hands })
  seat.hear({ _tag: 'Hold' })
  go(5 * MINUTE)
  back(60 * MINUTE)
  go(10 * MINUTE)
  expect(seat.state.seat._tag).toBe('Free')
  seat.hear({ _tag: 'Hold' })
  go(15 * MINUTE)
  expect([seat.state.seat._tag, waits]).toEqual(['Free', [15 * MINUTE, 15 * MINUTE]])
})
it('a time further off than a timer goes is waited for in parts', () => {
  const { hands, go, waits } = clock()
  const longest = 2 ** 31 - 1
  const { state: from } = machine.next(order, order.start, longest, { _tag: 'Hold' })
  const seat = machine.live(order, () => {}, { from, hands })
  go(longest)
  expect(seat.state.seat._tag).toBe('Held')
  go(15 * MINUTE)
  expect([seat.state.seat._tag, waits]).toEqual(['Free', [longest, 15 * MINUTE]])
})
it('one that throws stops nothing else, and is heard', () => {
  const { hands, go } = clock()
  const did: Array<string> = []
  const seat = machine.live(
    order,
    (job) => {
      did.push(job._tag)
      if (job._tag === 'Ask') throw new Error('no bank')
    },
    { hands },
  )
  seat.subscribe(() => {
    throw new Error('no page')
  })
  seat.hear({ _tag: 'Hold' })
  expect(() => go(0)).toThrow('no page')
  seat.hear({ _tag: 'Pay', ask: machine.id('1') })
  seat.hear({ _tag: 'Leave' })
  expect(did).toEqual(['Ask', 'Say'])
})
