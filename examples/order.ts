/** A seat, and the money for it. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '../src/index.ts'

const Seat = Schema.TaggedUnion({ Free: {}, Held: { until: machine.Due }, Sold: {} })
const Charge = Schema.TaggedUnion({
  Unasked: {},
  /** The bank may already have the money, so only the bank ends it. */
  Asked: { ask: machine.Id, again: Schema.Boolean },
  Taken: { receipt: machine.Id },
})
export const Order = Schema.Struct({ seat: Seat, charge: Charge })
export const Event = Schema.TaggedUnion({
  Hold: {},
  Leave: {},
  Pay: { ask: machine.Id },
  Paid: { receipt: machine.Id },
  Refused: {},
  Late: {},
})
const Why = Schema.Literals(['AlreadyTaken', 'AlreadyPaid', 'OnItsWay', 'NoSeat'])
export const Job = Schema.TaggedUnion({
  Ask: { ask: machine.Id },
  GiveBack: { receipt: machine.Id },
  Say: { why: Why },
})

const start: typeof Order.Type = { seat: { _tag: 'Free' }, charge: { _tag: 'Unasked' } }

export const order = machine.prove({
  state: Order,
  event: Event,
  job: Job,
  start,

  on: (s, e, now, jobs) => {
    const { seat, charge } = s
    const say = (why: typeof Why.Type) => {
      jobs.push({ _tag: 'Say', why })
      return s
    }
    const hold = () => ({ _tag: 'Held' as const, until: now.plus('15 minutes') })
    switch (e._tag) {
      case 'Hold':
        if (seat._tag === 'Sold') return say('AlreadyTaken')
        return seat._tag === 'Free' ? { ...s, seat: hold() } : s
      case 'Leave':
        if (charge._tag === 'Asked') return say('OnItsWay')
        if (charge._tag === 'Taken') jobs.push({ _tag: 'GiveBack', receipt: charge.receipt })
        return start
      case 'Late':
        if (seat._tag !== 'Held') return s
        return charge._tag === 'Asked' ? { ...s, seat: hold() } : { ...s, seat: { _tag: 'Free' } }
      case 'Pay': {
        if (charge._tag === 'Taken') return say('AlreadyPaid')
        if (seat._tag !== 'Held') return say('NoSeat')
        if (charge._tag === 'Asked' && (charge.again || charge.ask === e.ask))
          return say('OnItsWay')
        jobs.push({ _tag: 'Ask', ask: e.ask })
        return { ...s, charge: { _tag: 'Asked', ask: e.ask, again: charge._tag === 'Asked' } }
      }
      case 'Paid':
        if (charge._tag === 'Asked')
          return { seat: { _tag: 'Sold' }, charge: { _tag: 'Taken', receipt: e.receipt } }
        if (charge._tag === 'Unasked' || charge.receipt !== e.receipt)
          jobs.push({ _tag: 'GiveBack', receipt: e.receipt })
        return s
      case 'Refused':
        return charge._tag === 'Asked' ? { ...s, charge: { _tag: 'Unasked' } } : s
    }
  },

  due: ({ seat }) => (seat._tag === 'Held' ? [[seat.until, { _tag: 'Late' }]] : []),

  ignores: ({ seat, charge }) => {
    if (seat._tag === 'Free') return ['Leave', 'Refused', 'Late']
    if (seat._tag === 'Sold') return ['Paid', 'Refused', 'Late']
    return charge._tag === 'Unasked' ? ['Hold', 'Refused'] : ['Hold']
  },

  breaks: {
    /** Somebody would sit there for free. */
    SoldAndPaid: ({ to }) => to.seat._tag === 'Sold' && to.charge._tag !== 'Taken',
    /** Two would pay for the same seat. */
    PaidAndSold: ({ to }) => to.charge._tag === 'Taken' && to.seat._tag !== 'Sold',
    /** They would pay for nothing. */
    HeldWhileTheBankHasIt: ({ from, to }) =>
      from.charge._tag === 'Asked' && to.seat._tag === 'Free',
    /** They would think it is on its way. */
    GivenBackWithTheMoney: ({ from, to, jobs }) =>
      from.charge._tag === 'Taken' &&
      to.charge._tag === 'Unasked' &&
      !Array.some(jobs, (job) => job._tag === 'GiveBack'),
    /** The bank would take it, and nobody would know. */
    NoMoneyIsForgotten: ({ e, to, jobs }) =>
      e._tag === 'Paid' &&
      !(to.charge._tag === 'Taken' && to.charge.receipt === e.receipt) &&
      !Array.some(jobs, (job) => job._tag === 'GiveBack' && job.receipt === e.receipt),
  },

  saved: {
    table: 'orders',
    states: [
      { seat: { _tag: 'Free' }, charge: { _tag: 'Unasked' } },
      { seat: { _tag: 'Held', until: 0 }, charge: { _tag: 'Unasked' } },
      { seat: { _tag: 'Held', until: 0 }, charge: { _tag: 'Asked', ask: 'a', again: false } },
      { seat: { _tag: 'Held', until: 0 }, charge: { _tag: 'Asked', ask: 'a', again: true } },
      { seat: { _tag: 'Sold' }, charge: { _tag: 'Taken', receipt: 'a' } },
    ],
    jobs: [
      { _tag: 'Ask', ask: 'a' },
      { _tag: 'GiveBack', receipt: 'a' },
      { _tag: 'Say', why: 'NoSeat' },
      { _tag: 'Say', why: 'OnItsWay' },
      { _tag: 'Say', why: 'AlreadyPaid' },
      { _tag: 'Say', why: 'AlreadyTaken' },
    ],
  },
})
