/** What a type can hold, read from its schema: every value of it, and each value in words. */
import * as Array from 'effect/Array'
import * as Option from 'effect/Option'
import * as Number from 'effect/Number'
import * as Order from 'effect/Order'
import * as Predicate from 'effect/Predicate'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import type * as SchemaAST from 'effect/SchemaAST'
import * as String from 'effect/String'

import { Sealed } from './Machine.ts'

/** What is wrong with it, and the shortest way there. */
export class Wrong extends Schema.TaggedError<Wrong, { readonly brand: unique symbol }>()('Wrong', {
  why: Schema.String,
}) {
  override get message() {
    return this.why
  }
}
export const refuse = (why: string): never => {
  throw Wrong.make({ why })
}

/** An id, a turn, a time. */
type Mark = '#' | '~' | '@'
export type Shape =
  | { readonly _tag: 'Held'; readonly mark: Mark }
  | { readonly _tag: 'Word'; readonly is: SchemaAST.LiteralValue | null }
  | { readonly _tag: 'All'; readonly fields: ReadonlyArray<Field> }
  | { readonly _tag: 'Any'; readonly of: ReadonlyArray<Shape> }
interface Field {
  readonly name: string
  readonly of: Shape
}

const mark_of = (ast: SchemaAST.Declaration): Mark | undefined => {
  switch (ast.annotations?.['identifier']) {
    case 'nononono/Id':
      return '#'
    case 'nononono/Turn':
      return '~'
    case 'nononono/Due':
      return '@'
    default:
      return undefined
  }
}
const tag_of = (shape: Shape): string | undefined => {
  if (shape._tag !== 'All') return undefined
  for (const { name, of } of shape.fields)
    if (name === '_tag' && of._tag === 'Word' && Predicate.isString(of.is)) return of.is
  return undefined
}
/** Whether a value could be either. */
const alike = (a: Shape, b: Shape): boolean => {
  if (a._tag === 'All' && b._tag === 'All') return tag_of(a) === tag_of(b)
  if (a._tag === 'Held' && b._tag === 'Word')
    return typeof b.is === (a.mark === '#' ? 'string' : 'number')
  if (a._tag === 'Word' && b._tag === 'Held') return alike(b, a)
  return a._tag === b._tag && (a._tag !== 'Word' || b._tag !== 'Word' || a.is === b.is)
}

/** `what` is a state, an event or a job. */
export const shape_of = (what: string, schema: Schema.Constraint): Shape => {
  const known = new Map<SchemaAST.AST, Shape>()
  const read = (ast: SchemaAST.AST): Shape => {
    const shape = known.get(ast) ?? make(ast)
    known.set(ast, shape)
    return shape
  }
  const make = (ast: SchemaAST.AST): Shape => {
    if (ast.checks !== undefined)
      return refuse(`${what} has a check in its type: name what it can be, or say it in a law`)
    switch (ast._tag) {
      case 'Never':
        return { _tag: 'Any', of: [] }
      case 'Null':
        return { _tag: 'Word', is: null }
      case 'Literal':
        return { _tag: 'Word', is: ast.literal }
      case 'Boolean':
        return {
          _tag: 'Any',
          of: [
            { _tag: 'Word', is: false },
            { _tag: 'Word', is: true },
          ],
        }
      case 'Union': {
        const of = Array.flatMap(ast.types, (type) => {
          const one = read(type)
          return one._tag === 'Any' ? one.of : [one]
        })
        return Array.some(of, (a, i) => Array.some(of, (b, j) => i < j && alike(a, b)))
          ? refuse(`${what} holds one of two that look the same: give each a _tag of its own`)
          : { _tag: 'Any', of }
      }
      case 'Objects':
        return ast.indexSignatures.length > 0 ||
          Array.some(ast.propertySignatures, ({ type }) => type.context?.isOptional === true)
          ? refuse(
              `${what} holds a key that may be missing: name the two cases, or use Schema.NullOr`,
            )
          : {
              _tag: 'All',
              fields: Array.map(ast.propertySignatures, ({ name, type }) => ({
                name: globalThis.String(name),
                of: read(type),
              })),
            }
      case 'Declaration': {
        const mark = mark_of(ast)
        return mark === undefined ? endless(what) : { _tag: 'Held', mark }
      }
      default:
        return endless(what)
    }
  }
  return read(Schema.toType(schema).ast)
}
export const endless = (what: string): never =>
  refuse(`${what} holds a number or a text with no end: name what it can be, with Schema.Literals`)

/** The ids and the turns it is tried with: as many as a state and an event hold together, or it is refused. */
export const TRIED = 4
const HELD: Readonly<Record<Mark, ReadonlyArray<unknown>>> = {
  '#': ['a', 'b', 'c', 'd'],
  '~': [1, 2, 3, 4],
  '@': [0],
}

export const size = (shape: Shape): number => {
  switch (shape._tag) {
    case 'Held':
      return HELD[shape.mark].length
    case 'Word':
      return 1
    case 'All':
      return Number.multiplyAll(Array.map(shape.fields, (field) => size(field.of)))
    case 'Any':
      return Number.sumAll(Array.map(shape.of, size))
  }
}
const NOTHING: ReadonlyArray<object> = [{}]
export const every = (shape: Shape): ReadonlyArray<unknown> => {
  switch (shape._tag) {
    case 'Held':
      return HELD[shape.mark]
    case 'Word':
      return [shape.is]
    case 'All':
      return Array.reduce(shape.fields, NOTHING, (all, { name, of }) =>
        Array.flatMap(all, (one) => Array.map(every(of), (value) => ({ ...one, [name]: value }))),
      )
    case 'Any':
      return Array.flatMap(shape.of, every)
  }
}

const get = (held: unknown, name: string): unknown =>
  Predicate.hasProperty(held, name) ? held[name] : undefined
const fits = (shape: Shape, held: unknown): boolean => {
  switch (shape._tag) {
    case 'Held':
      return typeof Sealed.open(held) === (shape.mark === '#' ? 'string' : 'number')
    case 'Word':
      return held === shape.is
    case 'All':
      return Predicate.isObject(held) && get(held, '_tag') === tag_of(shape)
    case 'Any':
      return true
  }
}
const which = (of: ReadonlyArray<Shape>, held: unknown): Shape =>
  Option.getOrElse(
    Array.findFirst(of, (one) => fits(one, held)),
    () => refuse(`${Predicate.isString(held) ? held : typeof held} is nothing that it can be`),
  )

/** What to put in the place of an id, a turn or a time. */
export type Each = (held: unknown, mark: Mark) => unknown
/** The same value, with `each` in place of all of those, and nothing in it that can be changed. */
export const copy = (shape: Shape, held: unknown, each: Each): unknown => {
  switch (shape._tag) {
    case 'Held':
      return each(held, shape.mark)
    case 'Word':
      return held
    case 'All':
      return Object.freeze(
        Record.fromEntries(
          Array.map(
            shape.fields,
            ({ name, of }) => [name, copy(of, get(held, name), each)] as const,
          ),
        ),
      )
    case 'Any':
      return copy(which(shape.of, held), held, each)
  }
}

/**
 * `Held`, `@due`, `Asked`, `#a`, `!again`: every value says as many words as another in the same case, so that two that
 * differ never say the same. `met` is told each case it is in.
 */
export const words = (
  shape: Shape,
  held: unknown,
  met: (one: Shape) => void = () => {},
  name = '',
): ReadonlyArray<string> => {
  switch (shape._tag) {
    case 'Held':
      return [shape.mark === '@' ? '@due' : `${shape.mark}${globalThis.String(Sealed.open(held))}`]
    case 'Word':
      if (shape.is === null) return [`no ${name}`]
      if (typeof shape.is !== 'boolean' || name === '') return [globalThis.String(shape.is)]
      return [shape.is ? name : `!${name}`]
    case 'All':
      return Array.flatMap(shape.fields, (field) =>
        words(field.of, get(held, field.name), met, field.name),
      )
    case 'Any': {
      const one = which(shape.of, held)
      met(one)
      return words(one, held, met, name)
    }
  }
}
/** Every case there is in it. A yes or no is none. */
export const cases = (shape: Shape): ReadonlyArray<Shape> => {
  switch (shape._tag) {
    case 'All':
      return Array.flatMap(shape.fields, (field) => cases(field.of))
    case 'Any':
      return Array.flatMap(shape.of, (one) =>
        one._tag === 'Word' && typeof one.is === 'boolean' ? [] : [one, ...cases(one)],
      )
    default:
      return []
  }
}
export const case_name = (one: Shape): string =>
  tag_of(one) ?? (one._tag === 'Word' ? globalThis.String(one.is) : 'an id')

export const is_id = String.startsWith('#')
export const is_turn = String.startsWith('~')
/** The same for two that differ only in which ids they hold: they are told apart by which comes first. */
export const same_ids = (all: ReadonlyArray<string>): ReadonlyArray<string> => {
  const ids = Array.dedupe(Array.filter(all, is_id))
  return Array.map(all, (word) => (is_id(word) ? `#${ids.indexOf(word) + 1}` : word))
}
/** And turns by which is older. */
export const renamed = (all: ReadonlyArray<string>): ReadonlyArray<string> => {
  const age = Order.mapInput(Number.Order, (word: string) =>
    globalThis.Number(String.slice(1)(word)),
  )
  const turns = Array.sort(Array.dedupe(Array.filter(all, is_turn)), age)
  return Array.map(same_ids(all), (word) => (is_turn(word) ? `~${turns.indexOf(word) + 1}` : word))
}
export const kind = (all: ReadonlyArray<string>): string => Array.join(renamed(all), '\n')
/** For people: without what is not so. */
export const said = (all: ReadonlyArray<string>): string =>
  Array.join(Array.filter(all, Predicate.not(String.startsWith('!'))), ' ')

/** How it is kept: as JSON, and nothing in it that is not in its type. */
export interface Text<A> {
  readonly write: (one: A) => string
  readonly read: (text: string) => Option.Option<A>
}
export const text_of = <A>(schema: Schema.Codec<A, unknown>): Text<A> => {
  const codec = Schema.fromJsonString(schema)
  const encode = Schema.encodeOption(codec)
  const decode = Schema.decodeOption(codec)
  return {
    write: (one) => Option.getOrElse(encode(one), () => refuse('it can not be written as JSON')),
    read: (text) => decode(text, { onExcessProperty: 'error' }),
  }
}
