# TypeScript Machine

**Your compiler lets this through, but our state machine doesn’t.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/invitation-night.webp">
  <img src=".github/invitation-day.webp" width="840" alt="An invitation to dinner at Nora’s. It expired on Friday, and it still says: You’re in!">
</picture>

**No unintended state.** You write what something can be and what can happen to it, with Effect Schema. Every event is tried
in every state before it may run.

An app keeps `loading`, `error`, `data` and `retrying` apart, and sixteen combinations exist where four mean something. The
other twelve are the bugs: the spinner over the result, the refund for what was never paid, the timer of the last attempt
that ends this one. Here they are one state, and a machine only runs after every event was tried in every state it can come
to. If one is not answered, or a law breaks, it is refused, with the shortest way there.

## Start

It needs `effect` 4.1.5 or a later 4.1, and nothing else. It runs in Node, Bun, Cloudflare Workers and the browser.

```bash
pnpm add github:turbotobias/typescript-machine#v0.3.0
```

This is the invitation on the card. A machine is its types and a few functions:

```ts
/** An invitation: it runs out after a week, and nobody gets in late. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '@turbotobias/typescript-machine'

export const invite = machine.make({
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

A test proves it. `machine.prove` is an Effect that gives every move there is, or fails with `Wrong` and the reason:

```ts
it.effect('nobody gets in late', () =>
  Effect.gen(function* () {
    const moves = yield* machine.prove(invite)
    expect(moves).toMatchInlineSnapshot(`
      "New on Send -> Sent @due + Mail
      Sent @due on Accept -> Accepted + Welcome
      Sent @due on Late -> Expired"
    `)
  }),
)
```

Let an expired one in, as on the card. It compiles, and it is refused:

```text
it breaks NobodyGetsInLate: Expired on Accept -> Accepted
```

It is also proved by itself, the first time it runs anywhere but in production. There it is not: a bundler that sets
`process.env.NODE_ENV` leaves the whole proof out, so a page or a Worker starts at once.

## Run it

In a page or a program, where it wakes by itself when its time comes:

```ts
const it = machine.live(invite, (job) => (job._tag === 'Mail' ? mail() : welcome()))
it.hear({ _tag: 'Send' }) // what comes of a job is an event too: hear it
it.state // { _tag: 'Sent', until: … }
it.stop() // when it goes away
```

One step, for whoever keeps the state himself, in columns or a transaction of his own:

```ts
const { state, jobs, due } = machine.next(invite, was, Date.now(), { _tag: 'Accept' })
```

Saved, where any number of programs share it and any of them may die at any moment:

```ts
const rows = machine.sqlite(new DatabaseSync('rows.db'))
const invites = machine.kept(invite)

const program = Effect.gen(function* () {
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

### A page that can not carry Effect

It loads `@turbotobias/typescript-machine/live`, 1 kB, with `live`, `next` and what a machine needs of ids, turns and
times. The machine is a `Plain` one, and its test gives it the types: `machine.prove({ ...door, state, event, job })`.

## What is refused

| | |
| --- | --- |
| An event that a state forgot | It has to be answered, or named in `ignores` |
| A law that some move breaks | Shown with the move; a law that nothing could break is refused too |
| A state that nothing leaves, or that nothing leads to | Unless it says that it `ends` there |
| A job that nothing asks for | |
| A deadline that never comes, or that comes again for ever | |
| An id in an event that nobody compares | A late answer to an old question would pass for the new one |
| A number or a text without end | Name what it can be; an id, a turn and a time have types of their own |
| A machine that looks at the clock, chance, the network or what an id holds | The same state and event always give the same |
| A saved row or job that a new version can not open | What `saved` lists has to open for ever: only add to it |

**What it can not do:** a job is done at least once, so twice after a crash at the wrong moment. Give its id to whoever does
it. A machine that no test proves, that changes its answers after many calls, or that reads a variable of your own, is not
caught. It has run in Cloudflare’s local runtime, and not yet on Cloudflare itself.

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
- [examples/swap.ts](examples/swap.ts) and [cloud.ts](examples/cloud.ts): a search index is swapped for a new one, with Alchemy.
- [examples/invite.page.ts](examples/invite.page.ts): the invitation in a page, with Effect UI.
- [places/worker.ts](places/worker.ts): a Worker with D1 and a Durable Object.
- The same for [Swift](https://github.com/turbotobias/swift-machine),
  [Rust](https://github.com/turbotobias/rust-machine) and
  [Blood](https://github.com/turbotobias/blood-machine), with the same tables.
- [AGENTS.md](AGENTS.md): how to change this repository.
