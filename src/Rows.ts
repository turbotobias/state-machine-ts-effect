/** Saving: a row for each, and the jobs it still owes, kept in the same breath. */
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Option from 'effect/Option'
import * as Schema from 'effect/Schema'

/** It was not reached. Nothing is lost: whatever was not saved did not happen. */
export class Down extends Schema.TaggedError<Down, { readonly brand: unique symbol }>()('Down', {
  table: Schema.String,
  cause: Schema.Defect(),
}) {}
/** There is no row by that id. */
export class Missing extends Schema.TaggedError<Missing, { readonly brand: unique symbol }>()(
  'Missing',
  {
    id: Schema.String,
  },
) {}
/** What is saved there is nothing that this machine can be. */
export class Unknown extends Schema.TaggedError<Unknown, { readonly brand: unique symbol }>()(
  'Unknown',
  {
    text: Schema.String,
  },
) {}
/** Jobs that are still to do, and why. Each comes again in a minute. */
export class Undone extends Schema.TaggedError<Undone, { readonly brand: unique symbol }>()(
  'Undone',
  {
    left: Schema.Array(
      Schema.Struct({ id: Schema.String, what: Schema.String, why: Schema.Defect() }),
    ),
  },
) {}

export interface Row {
  readonly revision: number
  readonly text: string
}
export interface Owed {
  readonly n: number
  readonly id: string
  readonly job: string
}
/** What a row becomes, and the jobs it owes from then on. */
export interface Next {
  readonly text: string
  readonly due: Option.Option<number>
  readonly jobs: ReadonlyArray<string>
}

/** Where rows are. Each of these is one transaction, done whole or not at all. */
export class Rows extends Context.Service<
  Rows,
  {
    readonly read: (table: string, id: string) => Effect.Effect<Option.Option<Row>, Down>
    /** Writes the row and adds the jobs, when the row is still as it was read: none, or that revision. Says whether it did. */
    readonly save: (
      table: string,
      id: string,
      was: Option.Option<number>,
      next: Next,
    ) => Effect.Effect<boolean, Down>
    /** The ids whose time has come, the oldest first. */
    readonly late: (table: string, now: number) => Effect.Effect<ReadonlyArray<string>, Down>
    /** The oldest job whose time has come. Nobody else gets it before `again`. */
    readonly take: (
      table: string,
      now: number,
      again: number,
    ) => Effect.Effect<Option.Option<Owed>, Down>
    readonly done: (table: string, n: number) => Effect.Effect<void, Down>
  }
>()('nononono/Rows') {}
