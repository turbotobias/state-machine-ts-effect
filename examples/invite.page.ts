/** The invitation in a page, with Effect UI. */
import { Command, Subscription, UiSchema } from '@effect/ui'
import { Html } from '@effect/ui/html'
import * as Array from 'effect/Array'
import * as Clock from 'effect/Clock'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as Stream from 'effect/Stream'

import * as machine from '../src/index.ts'
import { invite } from './invite.ts'

export const Message = UiSchema.TaggedEnum({
  Clicked: { event: invite.event },
  Told: { now: Schema.Int, events: Schema.Array(invite.event) },
})
const told = (...events: ReadonlyArray<typeof invite.event.Type>) =>
  Effect.map(Clock.currentTimeMillis, (now) => Message.Told({ now, events }))

/** Says what was clicked, and when. */
export const Tell = Command.make('Tell', { args: { event: invite.event } }, ({ event }) =>
  told(event),
)
/** Does a job. Your app says how. */
export class Work extends Command.Service<Work>()('Work', { args: { job: invite.job } }) {}

export const Invitation = Html.component({
  name: 'Invitation',
  model: Schema.Struct({ it: invite.state }),
  message: Message,
}).make({
  init: () => ({ it: invite.start }),
  update: {
    Clicked: ($, { event }) => $.run(Tell.make({ event })),
    Told: ($, { now, events }) => {
      const { state, jobs } = machine.next(invite, $.model.it, now, ...events)
      return $.evolve({ it: state }).run(...Array.map(jobs, (job) => Work.make({ job })))
    },
  },
  // It wakes up when time is up.
  subscriptions: ({ model: { it } }) => [
    it._tag === 'Sent' &&
      Subscription.make('due', machine.number(it.until), (until) =>
        Stream.fromEffect(
          Clock.currentTimeMillis.pipe(
            Effect.flatMap((now) => Effect.sleep(Math.max(0, until - now))),
            Effect.andThen(told()),
          ),
        ),
      ),
  ],
  view: (h, { it }) => {
    switch (it._tag) {
      case 'New':
        return h.button.on('click', Message.Clicked({ event: { _tag: 'Send' } })).children('Send')
      case 'Sent':
        return h.button
          .on('click', Message.Clicked({ event: { _tag: 'Accept' } }))
          .children('Accept')
      case 'Accepted':
        return h.p('You’re in!')
      case 'Expired':
        return h.p('It has expired.')
    }
  },
})
