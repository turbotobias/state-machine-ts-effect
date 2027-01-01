import { Component } from '@effect/ui'
import { HtmlLocator, HtmlScene } from '@effect/ui/html/testing'
import { Locator, Story } from '@effect/ui/testing'
import { expect, it } from '@effect/vitest'
import * as Effect from 'effect/Effect'

import { Invitation, Message, Tell, Work } from './invite.page.ts'

const WEEK = 7 * 86_400_000
const sent = Message.Told({ now: 0, events: [{ _tag: 'Send' }] })

it.effect('a guest who is in time is in', () =>
  Effect.gen(function* () {
    const page = yield* HtmlScene.make(Invitation, {})
    page
      .click(HtmlLocator.role('button', { name: 'Send' }))
      .resolve(Tell, sent)
      .expectExact(Work)
      .resolve(Work, Component.noop)
      .click(HtmlLocator.role('button', { name: 'Accept' }))
      .resolve(Tell, Message.Told({ now: WEEK - 1, events: [{ _tag: 'Accept' }] }))
      .resolve(Work, Component.noop)
      .expect(Locator.text('You’re in!'))
      .toExist()
  }),
)
it.effect('a click that comes late is too late, and a page that waits wakes up', () =>
  Effect.gen(function* () {
    const late = yield* Story.make(Invitation, {})
    late.send(sent).resolve(Work, Component.noop)
    expect(late.subscriptions).toEqual([`due:${WEEK}`])
    late.send(Message.Told({ now: WEEK, events: [{ _tag: 'Accept' }] }))
    expect([late.model.it, late.subscriptions]).toEqual([{ _tag: 'Expired' }, []])
  }),
)
