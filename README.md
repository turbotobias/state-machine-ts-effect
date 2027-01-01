# TypeScript Machine

**TypeScript’s compiler lets this through.**

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/invitation-night.webp">
  <img src=".github/invitation-day.webp" width="840" alt="An invitation to dinner at Nora’s. It expired on Friday, and it still says: You’re in!">
</picture>
</p>

## The idea

An invitation has four **states**. Three **events** can happen to it.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/moves-night.svg">
  <img src=".github/moves-day.svg" width="640" alt="New becomes Sent on Send. Sent becomes Accepted on Accept, or Expired on Late, after 7 days. From Expired to Accepted there is no way: it is refused.">
</picture>
</p>

Four states times three events is 12 boxes. We try all 12.

| | Send | Accept | Late |
| --- | --- | --- | --- |
| **New** | **Sent** | stays | stays |
| **Sent** | stays | **Accepted** | **Expired** |
| **Accepted** | stays | stays | stays |
| **Expired** | stays | stays | stays |

The bug on the card is in one box: **Expired** and **Accept**.

Forget a box, and your test fails. Break a rule, and your test fails.

### When to use it

| Use it | Don’t |
| --- | --- |
| A payment, a booking, an invitation | One value that nothing depends on |
| Loading, error and retry together | A plain on and off switch |
| Anything with a timer | A sum or a list |

## Why

Most apps use loose flags: `loading`, `error`, `data`, `retrying`. Each is on or off. That makes 16 combinations.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/flags-night.svg">
  <img src=".github/flags-day.svg" width="640" alt="All 16 combinations of four flags. In 4 of them one flag is on, and they make sense. The other 12 are bugs, such as loading and data at once.">
</picture>
</p>

| The bug | What went wrong |
| --- | --- |
| A spinner on top of the result | `loading` and `data` are both on |
| A refund for something nobody paid | The refund never asked if it was paid |
| A new try that stops too early | The timer of the old try was still running |

Here there are no loose flags. There is one state at a time.

## Install

**With an agent.** Paste this:

```text
Use https://github.com/turbotobias/typescript-machine here. Its README says when and how.
```

**By hand.**

```bash
pnpm add github:turbotobias/typescript-machine#v0.4.0
```

| Needs | Runs in |
| --- | --- |
| `effect` 4.1.5, or a later 4.1 | Node, Bun, Cloudflare Workers, the browser |

## Write it

This is the invitation on the card. Give it a file of its own.

**1. What can it be?**

```ts
state: Schema.TaggedUnion({ New: {}, Sent: { until: machine.Due }, Accepted: {}, Expired: {} }),
start: { _tag: 'New' },
```

**2. What can happen?**

```ts
event: Schema.TaggedUnion({ Send: {}, Accept: {}, Late: {} }),
```

**3. What work does it ask for?**

```ts
job: Schema.TaggedUnion({ Mail: {}, Welcome: {} }),
```

**4. What happens when?**

```ts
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
```

**5. What comes by itself, and when?**

```ts
due: (s) => (s._tag === 'Sent' ? [[s.until, { _tag: 'Late' }]] : []),
```

No timer? Leave it out.

**6. When does nothing happen?**

```ts
ignores: (s) => {
  if (s._tag === 'New') return ['Accept', 'Late']
  return s._tag === 'Sent' ? ['Send'] : ['Send', 'Accept', 'Late']
},
```

Does it only sometimes do nothing? It goes in the list too.

**7. Where may it end?**

```ts
ends: (s) => s._tag === 'Accepted' || s._tag === 'Expired',
```

It never ends? Leave it out.

**8. What must never happen?**

Each rule says what would break it. It can look at `from`, `e`, `to` and `jobs`.

```ts
breaks: {
  NobodyGetsInLate: ({ from, to }) => from._tag === 'Expired' && to._tag === 'Accepted',
  OnlyGuestsAreWelcomed: ({ to, jobs }) =>
    to._tag !== 'Accepted' && Array.some(jobs, (job) => job._tag === 'Welcome'),
},
```

<details>
<summary><b>The whole file</b></summary>

```ts
/** An invitation. It runs out after a week. Nobody gets in late. */
import * as Array from 'effect/Array'
import * as Schema from 'effect/Schema'

import * as machine from '@turbotobias/typescript-machine'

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
```

</details>

## When two answers can come

You send a photo. It is slow, so you send it again. Now two answers can come. Only the last one counts.

Give each try an id. Keep it in the state. Compare it when the answer comes.

```ts
state: Schema.TaggedUnion({ Idle: {}, Sending: { id: machine.Id }, Sent: {} }),
event: Schema.TaggedUnion({ Send: { id: machine.Id }, Arrived: { id: machine.Id } }),
on: (s, e, _, jobs) => {
  if (s._tag !== 'Sent' && e._tag === 'Send') {
    jobs.push({ _tag: 'Put', id: e.id })
    return { _tag: 'Sending', id: e.id }
  }
  // An old answer has another id. Nothing happens.
  return s._tag === 'Sending' && e._tag === 'Arrived' && e.id === s.id ? { _tag: 'Sent' } : s
},
ignores: (s) => (s._tag === 'Sent' ? ['Send', 'Arrived'] : ['Arrived']),
```

The test tries both: the same id, and another one.

A state, an event and a job can hold these:

| It says | Use | Compare | Make one |
| --- | --- | --- | --- |
| Which one | `machine.Id` | `a === b` | `machine.id('42')` |
| Which came first | `machine.Turn` | `machine.newer(a, b)` | `machine.turn(7)` |
| Until when | `machine.Due` | It goes in `due` | `now.plus('7 days')` |
| One of a few words | `Schema.Literals(['TooLong', 'Lost'])` | `a === 'Lost'` | `'Lost'` |

Make ids and turns outside the machine, and send them in.

## Test it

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

No list yet? Leave it empty. It fills itself in.

Now let a late guest in, as on the card. It compiles. The test says no:

```text
it breaks NobodyGetsInLate: Expired on Accept -> Accepted
```

No test yet? It is also checked the first time it runs on your computer. Not in production, so your app starts fast.

## Run it

**In a program.** It wakes up by itself when time is up. What comes of a job is an event too: `hear` it.

```ts
const it = machine.live(invite, (job) => (job._tag === 'Mail' ? mail() : welcome()))

it.subscribe(draw) // called after each change
it.hear({ _tag: 'Send' }) // tell it what happened
it.state // { _tag: 'Sent', until: … }
it.stop() // when you are done
```

**In a page, with Effect UI.** The page keeps the state. A click is an event.

```ts
update: {
  Clicked: ($, { event }) => $.run(Tell.make({ event })),
  Told: ($, { now, events }) => {
    const { state, jobs } = machine.next(invite, $.model.it, now, ...events)
    return $.evolve({ it: state }).run(...Array.map(jobs, (job) => Work.make({ job })))
  },
},
```

[The whole page](examples/invite.page.ts)

**One step at a time.** You keep the state yourself.

```ts
const { state, jobs, due } = machine.next(invite, was, Date.now(), { _tag: 'Accept' })
```

**In a tiny page, without Effect.** Load `@turbotobias/typescript-machine/live`. It is 1 kB. The types live in the test: `machine.prove({ ...door, state, event, job })`.

**In a database.** Many copies of your program can share it. Any of them can crash.

Add its table to the machine, and one of each state and job. Later, only add to this list. Never remove.

```ts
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
```

Then:

```ts
const rows = machine.sqlite(new DatabaseSync('rows.db'))
const invites = machine.kept(invite)

const program = Effect.gen(function* () {
  yield* invites.create('ada')
  yield* invites.send('ada', { _tag: 'Send' })
  // Every minute: do what is due.
  yield* invites.tick((id, job, key) => (job._tag === 'Mail' ? mail(id, key) : welcome(id, key)))
}).pipe(Effect.provide(rows))
```

| Save it in | With | Who calls `tick` |
| --- | --- | --- |
| SQLite, in Node or Bun | `machine.sqlite(new DatabaseSync('rows.db'))` | You, every minute |
| Cloudflare D1 | `machine.d1(env.DB)` | A cron |
| A Durable Object | `machine.durable(ctx.storage)` | Its `alarm()`. It sets the alarm itself |

The state and its jobs are saved together, or not at all. A job's answer and its “done” are saved together too.

A job that fails is tried again after a minute, with the same `key`. No other job has that key. Give it to whoever does the job. Many mail and payment services skip a key they have seen.

## What it can’t do, on purpose

| It can’t | Why not |
| --- | --- |
| **Do a job exactly once** | Nobody can. Your app can crash after the mail is sent, but before that is saved. So the job runs again, with the same `key`. Give the key to the mail service, and it skips the second one |
| **Look outside itself** | The same box must always give the same answer. If it could look at the clock or your variables, testing every box would prove nothing |
| **Take any number or text** | There would be no end of boxes to try. Name the values it can have, or keep it outside and send its id |
| **Be shared by an app and its server** | You update one before the other. Then they no longer agree on the states. Send events instead |
| **Save in every database** | Each one must survive a crash in the middle. We keep few, and test them hard |

## Good habits

| Do | Not |
| --- | --- |
| An answer from outside is three events: **yes**, **no**, **don’t know** | Treat “don’t know” as “no” |
| Give each question an id, and each answer the same id | Trust the last answer |
| Put a deadline in the state, with `Due` | Start your own timer |
| Ask for work in `jobs` | Do work inside `on` |
| Keep the list of moves in your test. When it changes, read it | Update it without reading |
| Let an app and its server send each other events | Share one machine between them |

## More

| Look at | What it is |
| --- | --- |
| [A seat and its payment](examples/order.ts) | A bigger example, with a rule for each way to lose money |
| [A page](examples/invite.page.ts) | The invitation, with Effect UI |
| [A Worker](places/worker.ts) | With D1 and a Durable Object |
| [Swift](https://github.com/turbotobias/swift-machine) · [Rust](https://github.com/turbotobias/rust-machine) · [Blood](https://github.com/turbotobias/blood-machine) | The same, in other languages |
| [AGENTS.md](AGENTS.md) | How to change this repository |
