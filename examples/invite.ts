/** An invitation: it runs out after a week, and nobody gets in late. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '../src/index.ts'

export const invite = machine.prove({
  state: Schema.TaggedUnion({ New: {}, Sent: { until: machine.Due }, Accepted: {}, Expired: {} }),
  event: Schema.TaggedUnion({ Send: {}, Accept: {}, Late: {} }),
  job: Schema.TaggedUnion({ Mail: {}, Welcome: {} }),
  start: { _tag: 'New' },

  // What it is after `e`. What is to be done about it goes into `jobs`.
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
  // The times it waits for, and the event that comes at each.
  due: (s) => (s._tag === 'Sent' ? [[s.until, { _tag: 'Late' }]] : []),

  // Every state says which events do nothing there. One too many or too few is refused.
  ignores: (s) => {
    if (s._tag === 'New') return ['Accept', 'Late']
    return s._tag === 'Sent' ? ['Send'] : ['Send', 'Accept', 'Late']
  },
  // Where it may stay for good.
  ends: (s) => s._tag === 'Accepted' || s._tag === 'Expired',
  // The laws, each by what would break it.
  breaks: {
    NobodyGetsInLate: ({ from, to }) => from._tag === 'Expired' && to._tag === 'Accepted',
    OnlyGuestsAreWelcomed: ({ to, jobs }) =>
      to._tag !== 'Accepted' && Array.some(jobs, (job) => job._tag === 'Welcome'),
  },

  // Only for one that is saved: its table, and one of every kind of state and job ever written there.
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
