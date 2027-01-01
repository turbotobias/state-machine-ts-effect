/** No unintended state: a machine is its types and a few functions, and every event is tried in every state. */
import * as Schema from 'effect/Schema'

import { is_due, is_id, is_turn } from './Live.ts'
import type { Due as ADue, Id as AnId, Runs, Turn as ATurn } from './Live.ts'

export interface Tagged {
  readonly _tag: string
}
/**
 * A machine without its types, for a page that can not carry Effect. Its test gives them: `prove({ ...door, state, event,
 * job })`. None of it can read a clock, a file or an id: the proof takes all of that away.
 */
export interface Plain<S, E extends Tagged, J, L extends string> extends Runs<S, E, J> {
  /** Every event that may do nothing here, always or for some of what it holds. One too many or too few is refused. */
  readonly ignores: (s: S) => ReadonlyArray<NoInfer<E>['_tag']>
  /** The laws, each by what breaks it. */
  readonly breaks: Readonly<Record<L, (move: Move<S, E, J>) => boolean>>
  /** Whether it may stay like this for good. */
  readonly ends?: (s: S) => boolean
  /**
   * What outlives the program: the name of its tables, and one of every kind of state and of job that was ever written
   * there. All of them have to open, now and later: only add to these.
   */
  readonly saved?: {
    readonly table: string
    readonly states: ReadonlyArray<Schema.Json>
    readonly jobs: ReadonlyArray<Schema.Json>
  }
}
/** `state` is what it can be, `event` what can happen, `job` what is to be done about it, and `L` the names of the laws. */
export interface Machine<S, E extends Tagged, J, L extends string> extends Plain<S, E, J, L> {
  readonly state: Schema.Codec<S, unknown>
  readonly event: Schema.Codec<E, unknown>
  readonly job: Schema.Codec<J, unknown>
}
/** One with `saved`: `kept` runs it. */
export type SavedMachine<S, E extends Tagged, J, L extends string> = Machine<S, E, J, L> &
  Required<Pick<Machine<S, E, J, L>, 'saved'>>
export interface Move<S, E, J> {
  readonly from: S
  readonly e: E
  readonly to: S
  readonly jobs: ReadonlyArray<J>
}
/** What is wrong with it, and the shortest way there. */
export class Wrong extends Schema.TaggedError<Wrong, { readonly brand: unique symbol }>()('Wrong', {
  message: Schema.String,
}) {}
export const refuse = (message: string): never => {
  throw Wrong.make({ message })
}
export const wrong_of = (cause: unknown): Wrong =>
  Schema.is(Wrong)(cause) ? cause : Wrong.make({ message: `it throws ${String(cause)}` })
export const looks_at = (what: string) =>
  refuse(`it looks at ${what}, and only what it is told may count`)

const opaque = <A>(identifier: string, is: (held: unknown) => held is A) =>
  Schema.declare(is, { identifier })
export const Id = opaque<AnId>('typescript-machine/Id', is_id)
export type Id = AnId
export const Turn = opaque<ATurn>('typescript-machine/Turn', is_turn)
export type Turn = ATurn
export const Due = opaque<ADue>('typescript-machine/Due', is_due)
export type Due = ADue
