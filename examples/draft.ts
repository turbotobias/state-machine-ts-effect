/** A text written on two devices: the newest is kept. */
import * as Schema from 'effect/Schema'

import * as no from '../no/index.ts'

export const Draft = Schema.TaggedUnion({ Empty: {}, Saved: { last: no.Turn } })
export const Event = Schema.TaggedUnion({ Wrote: { turn: no.Turn }, Clear: {} })
export const Job = Schema.TaggedUnion({ Keep: {} })

export const draft = no.machine({ state: Draft, event: Event, job: Job })({
  start: { _tag: 'Empty' },
  on: (s, e, _now, jobs) => {
    switch (e._tag) {
      case 'Wrote':
        if (s._tag === 'Saved' && !no.newer(e.turn, s.last)) return s
        jobs.push({ _tag: 'Keep' })
        return { _tag: 'Saved', last: e.turn }
      case 'Clear':
        return { _tag: 'Empty' }
    }
  },
  ignores: (s) => (s._tag === 'Empty' ? ['Clear'] : ['Wrote']),
  breaks: {
    /** What they wrote last would be gone. */
    TheNewestStays: ({ from, to }) =>
      from._tag === 'Saved' && to._tag === 'Saved' && no.newer(from.last, to.last),
  },
})
