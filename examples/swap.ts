/** A search index is swapped for a new one. The search never stops. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '../src/index.ts'

const State = Schema.TaggedUnion({
  Old: {},
  Filling: { until: machine.Due },
  Trying: { until: machine.Due },
  New: {},
  Back: {},
})
export type Swap = typeof State.Type

export const swap = machine.make({
  state: State,
  event: Schema.TaggedUnion({ Start: {}, Filled: {}, Bad: {}, Late: {} }),
  job: Schema.TaggedUnion({ Deploy: {}, Fill: {} }),
  start: { _tag: 'Old' },

  // Each move is a new deploy.
  on: (s, e, now, jobs) => {
    const deploy = (to: Swap) => {
      jobs.push({ _tag: 'Deploy' })
      return to
    }
    if (s._tag === 'Old' && e._tag === 'Start') {
      const to = deploy({ _tag: 'Filling', until: now.plus('1 hour') })
      jobs.push({ _tag: 'Fill' })
      return to
    }
    if (s._tag === 'Filling' && e._tag === 'Filled')
      return deploy({ _tag: 'Trying', until: now.plus('1 day') })
    if (s._tag === 'Trying' && e._tag === 'Late') return deploy({ _tag: 'New' })
    const tries = s._tag === 'Filling' || s._tag === 'Trying'
    return tries && (e._tag === 'Bad' || e._tag === 'Late') ? deploy({ _tag: 'Back' }) : s
  },
  due: (s) => (s._tag === 'Filling' || s._tag === 'Trying' ? [[s.until, { _tag: 'Late' }]] : []),

  ignores: (s) => {
    switch (s._tag) {
      case 'Old':
        return ['Filled', 'Bad', 'Late']
      case 'Filling':
        return ['Start']
      case 'Trying':
        return ['Start', 'Filled']
      case 'New':
      case 'Back':
        return ['Start', 'Filled', 'Bad', 'Late']
    }
  },
  ends: (s) => s._tag === 'New' || s._tag === 'Back',
  breaks: {
    NothingEmptyIsSearched: ({ from, e, to }) =>
      from._tag !== to._tag && to._tag === 'Trying' && e._tag !== 'Filled',
    TheOldOneGoesLast: ({ from, to }) =>
      from._tag !== to._tag && to._tag === 'New' && from._tag !== 'Trying',
    TheCloudIsTold: ({ from, to, jobs }) =>
      from._tag !== to._tag && !Array.some(jobs, (job) => job._tag === 'Deploy'),
  },

  saved: {
    table: 'swaps',
    states: [
      { _tag: 'Old' },
      { _tag: 'Filling', until: 0 },
      { _tag: 'Trying', until: 0 },
      { _tag: 'New' },
      { _tag: 'Back' },
    ],
    jobs: [{ _tag: 'Deploy' }, { _tag: 'Fill' }],
  },
})
