/** An invitation. It runs out after a week. Nobody gets in late. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '../src/index.ts'

export const invite = machine.make({
  state: Schema.TaggedUnion({ New: {}, Sent: { until: machine.Due }, Accepted: {}, Expired: {} }),
  event: Schema.TaggedUnion({ Send: {}, Accept: {}, Late: {} }),
  job: Schema.TaggedUnion({ Mail: {}, Welcome: {} }),
  start: { _tag: 'New' },

  // What happens when? Work goes into `jobs`.
  on: (s, e, now, jobs) => {
    if (s._tag === 'New' && e._tag === 'Send') {
      jobs.push({ _tag: 'Mail' })
      return { _tag: 'Sent', until: now.plus('7 days') }
    }
    if (s._tag === 'Sent' && e._tag === 'Accept') {
      jobs.push({ _tag: 'Welcome' })
      return { _tag: 'Accepted' }
    }
    return s._tag === 'Sent' && e._tag === 'Late' ? { _tag: 'Expired' } : s
  },
  // What comes by itself, and when?
  due: (s) => (s._tag === 'Sent' ? [[s.until, { _tag: 'Late' }]] : []),

  // When does nothing happen?
  ignores: (s) => {
    if (s._tag === 'New') return ['Accept', 'Late']
    return s._tag === 'Sent' ? ['Send'] : ['Send', 'Accept', 'Late']
  },
  // Where may it end?
  ends: (s) => s._tag === 'Accepted' || s._tag === 'Expired',
  // What must never happen?
  breaks: {
    NobodyGetsInLate: ({ from, to }) => from._tag === 'Expired' && to._tag === 'Accepted',
    OnlyGuestsAreWelcomed: ({ to, jobs }) =>
      to._tag !== 'Accepted' && Array.some(jobs, (job) => job._tag === 'Welcome'),
  },

  // Only if you save it: its table, and one of each state and job you ever saved.
  saved: {
    table: 'invites',
    states: [
      { _tag: 'New' },
      { _tag: 'Sent', until: 0 },
      { _tag: 'Accepted' },
      { _tag: 'Expired' },
    ],
    jobs: [{ _tag: 'Mail' }, { _tag: 'Welcome' }],
  },
})
