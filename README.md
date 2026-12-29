# State machine for TypeScript and Effect

**No unintended state.** You write what something can be and what can happen to it, with Effect Schema. Every event is tried
in every state before it may run.

An app keeps `loading`, `error`, `data` and `retrying` apart, and sixteen combinations exist where four mean something. The
other twelve are the bugs: the spinner over the result, the refund for what was never paid, the timer of the last attempt
that ends this one. Here they are one state, and a machine only runs after every event was tried in every state it can come
to. If one is not answered, or a law breaks, it is refused, with the shortest way there.

## Start

It needs `effect` 4.1.5 or a later 4.1, and nothing else. It runs in Node, Bun, Cloudflare Workers and the browser.

```bash
pnpm add github:turbotobias/state-machine-ts-effect#v0.1.0
```

A machine is its types and a few functions:

```ts
/** An invitation: it runs out after a week, and nobody gets in late. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '@turbotobias/state-machine-ts-effect'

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
```

`machine.prove` is an Effect that gives the machine, or fails with `Wrong` and the reason. It takes milliseconds: do it once
where the program starts, and in a test, with every move there is:

```ts
it.effect('nobody gets in late', () =>
  Effect.gen(function* () {
    const { moves } = yield* invite
    expect(moves).toMatchInlineSnapshot(`
      "New on Send -> Sent @due + Mail
      Sent @due on Accept -> Accepted + Welcome
      Sent @due on Late -> Expired"
    `)
  }),
)
```

## Run it

In memory, for a page or a screen:

```ts
const { hold } = yield* invite
const held = hold()
const jobs = yield* held.hear({ _tag: 'Send' }) // [{ _tag: 'Mail' }]
held.state // { _tag: 'Sent', until: … }
held.due // when to call `held.wake`
```

Saved, where any number of programs share it and any of them may die at any moment:

```ts
const rows = machine.sqlite(new DatabaseSync('rows.db'))

const program = Effect.gen(function* () {
  const invites = yield* invite
  yield* invites.create('ada')
  yield* invites.send('ada', { _tag: 'Send' })
  // From a cron or an alarm: every deadline that has come, and every job that is owed.
  yield* invites.tick((id, job) => (job._tag === 'Mail' ? mail(id) : welcome(id)))
}).pipe(Effect.provide(rows))
```

| Where | |
| --- | --- |
| SQLite in Node or Bun | `machine.sqlite(new DatabaseSync('rows.db'))` |
| Cloudflare D1 | `machine.d1(env.DB)`, and `tick` from a cron |
| A Durable Object | `machine.durable(ctx.storage)`: it sets its own alarm; call `tick` in `alarm()` |

A row and the jobs it owes are saved together or not at all. When a job fails it comes again in a minute. When `work` gives
an event, that is what came of it, and the machine is told.

## What is refused

| | |
| --- | --- |
| An event that a state forgot | It has to be answered, or named in `ignores` |
| A law that some move breaks | Shown with the move; a law that nothing could break is refused too |
| A state that nothing leaves, or that nothing leads to | Unless it says that it `ends` there |
| A deadline that never comes, or that comes again for ever | |
| An id in an event that nobody compares | A late answer to an old question would pass for the new one |
| A number or a text without end | Name what it can be; an id, a turn and a time have types of their own |
| A machine that looks at the clock, chance, the network or what an id holds | The same state and event always give the same |
| A saved row or job that a new version can not open | What `saved` lists has to open for ever: only add to it |

**What it can not do:** a job is done at least once, so twice after a crash at the wrong moment. Give its id to whoever does
it. A machine that changes its answers after many calls, or that
reads a variable of your own, is not caught. It has run in Cloudflare’s local runtime, and not yet on Cloudflare itself.

## When, and how

- **Use it** when two or more values limit each other: flags, a status and a timestamp, a request that is out, a timer, a
  count of tries. One value that nothing depends on stays a plain variable.
- Write down the combinations that mean something. Those are the states, and each holds only what it has. The ones that must
  not be are the laws.
- An answer from outside is three events: yes, no, and nobody knows. It carries the id of what was asked.
- A deadline is a field with `Due` and an entry in `due`, never a timer of your own.
- `on` does nothing itself: it puts jobs in `jobs`, and `tick` does them after they are saved.
- Keep the list of moves in a test. When it changes, read it: that is what your change does.
- One machine lives in one program. Between programs, send events and show what comes out, never the state.

## More

- [examples/order.ts](examples/order.ts): a seat, its hold and its payment, with a law for each way to lose money.
- [places/worker.ts](places/worker.ts): a Worker with D1 and a Durable Object.
- [state-machine-blood](https://github.com/turbotobias/state-machine-blood): the same in Blood, with the same tables and JSON.
- [AGENTS.md](AGENTS.md): how to change this repository.
