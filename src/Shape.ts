/** What a type can hold, read from its schema: every value of it, and each value in words. */
import * as Array from 'effect/Array'
import { flow } from 'effect/Function'
import * as Number from 'effect/Number'
import * as Option from 'effect/Option'
import * as Order from 'effect/Order'
import * as Predicate from 'effect/Predicate'
import * as Record from 'effect/Record'
import * as Schema from 'effect/Schema'
import type * as SchemaAST from 'effect/SchemaAST'
import * as String from 'effect/String'

import { refuse, Sealed, typed } from './Machine.ts'

/** An id, a turn, a time; and any other word. */
type Mark = '#' | '~' | '@' | ''
/** Gives what to put in the place of what is there, in the field `name`. */
export type Each = (held: unknown, mark: Mark, name: string) => unknown
export interface Shape {
  readonly name: string
  /** What tells it from the others that it could be. */
  readonly look: string
  readonly size: number
  readonly all: () => ReadonlyArray<unknown>
  /** Every case there is in it. A yes or no is none. */
  readonly cases: ReadonlyArray<Shape>
  /** The same value, with `each` in place of every word, and nothing in it that can be changed. */
  readonly copy: (held: unknown, each: Each, name: string, met: (one: Shape) => void) => unknown
}

/** The ids and the turns it is tried with: as many as a state and an event hold together, or it is refused. */
export const TRIED = 4
const held = (mark: Mark, all: ReadonlyArray<unknown>): Shape => ({
  name: 'an id',
  look: typeof all[0],
  size: all.length,
  all: () => all,
  cases: [],
  copy: (one, each, name) => each(one, mark, name),
})
const HELD: Readonly<Record<string, Shape>> = {
  'state-machine/Id': held('#', ['a', 'b', 'c', 'd']),
  'state-machine/Turn': held('~', [1, 2, 3, 4]),
  'state-machine/Due': held('@', [0]),
}
const word = (is: SchemaAST.LiteralValue | null): Shape => ({
  ...held('', [is]),
  name: globalThis.String(is),
  look: `${typeof is} (${globalThis.String(is)})`,
})

const get = (one: unknown, name: string) =>
  Predicate.hasProperty(one, name) ? one[name] : undefined
const NOTHING: ReadonlyArray<object> = [{}]
const struct = (fields: ReadonlyArray<readonly [name: string, of: Shape]>): Shape => {
  const tag = Record.fromEntries(fields)['_tag']?.name ?? ''
  return {
    name: tag,
    look: `{${tag}}`,
    size: Number.multiplyAll(Array.map(fields, ([, { size }]) => size)),
    all: () =>
      Array.reduce(fields, NOTHING, (all, [name, of]) =>
        Array.flatMap(all, (one) => Array.map(of.all(), (value) => ({ ...one, [name]: value }))),
      ),
    cases: Array.flatMap(fields, ([, { cases }]) => cases),
    copy: (one, each, _, met) => {
      const copied = Array.map(
        fields,
        ([name, of]) => [name, of.copy(get(one, name), each, name, met)] as const,
      )
      return Object.freeze(Record.fromEntries(copied))
    },
  }
}
const looks = (one: unknown) => {
  const is = Sealed.open(one)
  return Predicate.isObject(is)
    ? [`{${globalThis.String(get(is, '_tag') ?? '')}}`]
    : [typeof is, `${typeof is} (${globalThis.String(is)})`]
}
const union = (what: string, of: ReadonlyArray<Shape>): Shape => {
  // A word is `string (it)`, so any text looks like it too.
  const twice = Array.some(of, (a, i) =>
    Array.some(of, (b, j) => i !== j && String.startsWith(`${b.look} `)(`${a.look} `)),
  )
  if (twice) refuse(`${what} holds one of two that look the same: give each a _tag of its own`)
  return {
    name: '',
    look: '',
    size: Number.sumAll(Array.map(of, ({ size }) => size)),
    all: () => Array.flatMap(of, (one) => one.all()),
    cases: Array.flatMap(of, (one) =>
      String.startsWith('boolean')(one.look) ? [] : [one, ...one.cases],
    ),
    copy: (one, each, name, met) => {
      const is = Array.findFirst(of, ({ look }) => looks(one).includes(look))
      if (Option.isNone(is))
        return refuse(`${globalThis.String(Sealed.open(one))} is nothing that it can be`)
      met(is.value)
      return is.value.copy(one, each, name, met)
    },
  }
}

/** `what` is a state, an event or a job. */
const shape_of = (what: string, schema: Schema.Constraint, most: number): Shape => {
  const endless = `${what} holds a number or a text with no end: name what it can be, with Schema.Literals`
  const known = new Map<SchemaAST.AST, ReadonlyArray<Shape>>()
  const read = (ast: SchemaAST.AST): ReadonlyArray<Shape> => {
    const shapes = known.get(ast) ?? any_of(ast)
    known.set(ast, shapes)
    return shapes
  }
  const one = (ast: SchemaAST.AST): Shape => {
    const [first, ...others] = read(ast)
    return first !== undefined && others.length === 0 ? first : union(what, read(ast))
  }
  const any_of = (ast: SchemaAST.AST): ReadonlyArray<Shape> => {
    if (ast.checks !== undefined)
      return refuse(`${what} has a check in its type: name what it can be, or say it in a law`)
    switch (ast._tag) {
      case 'Never':
        return []
      case 'Null':
        return [word(null)]
      case 'Literal':
        return [word(ast.literal)]
      case 'Boolean':
        return [word(false), word(true)]
      case 'Union':
        return Array.flatMap(ast.types, read)
      case 'Objects': {
        const fields = ast.propertySignatures
        const may_miss = Array.some(fields, ({ type }) => type.context?.isOptional === true)
        if (may_miss || ast.indexSignatures.length > 0)
          refuse(
            `${what} holds a key that may be missing: name the two cases, or use Schema.NullOr`,
          )
        return [struct(Array.map(fields, ({ name, type }) => [globalThis.String(name), one(type)]))]
      }
      case 'Declaration':
        return [HELD[globalThis.String(ast.annotations?.['identifier'])] ?? refuse(endless)]
      default:
        return refuse(endless)
    }
  }
  const shape = one(Schema.toType(schema).ast)
  return shape.size > most ? refuse(endless) : shape
}

export const is_id = String.startsWith('#')
export const is_turn = String.startsWith('~')
export const lines = Array.join('\n')
const numbered = (mark: Mark, order: Order.Order<string>) => (all: ReadonlyArray<string>) => {
  const is = String.startsWith(mark)
  const held = Array.sort(Array.dedupe(Array.filter(all, is)), order)
  return Array.map(all, (one) => (is(one) ? `${mark}${held.indexOf(one) + 1}` : one))
}
/** The same for two that differ only in which ids they hold: they are told apart by which comes first. */
export const same_ids = numbered('#', () => 0)
const age = Order.mapInput(Number.Order, (one: string) => globalThis.Number(String.slice(1)(one)))
/** And turns by which is older. */
export const renamed = flow(same_ids, numbered('~', age))
/** For people: without what is not so. */
export const said = (all: ReadonlyArray<string>): string =>
  Array.join(Array.filter(all, Predicate.not(String.startsWith('!'))), ' ')

/** All that is asked of a type. */
export type Type<A> = ReturnType<typeof type_of<A>>
export const type_of = <A>(what: string, schema: Schema.Codec<A, unknown>, most = Infinity) => {
  const shape = shape_of(what, schema, most)
  const codec = Schema.fromJsonString(schema)
  const [encode, decode] = [Schema.encodeOption(codec), Schema.decodeOption(codec)]
  const copy = (one: unknown, each: Each): A =>
    typed(
      Schema.is(schema),
      shape.copy(one, each, '', () => {}),
    )
  /**
   * `Held`, `@due`, `Asked`, `#a`, `!again`: every value says as many words as another in the same case, so that two
   * that differ never say the same. `met` is told each case it is in.
   */
  const words = (one: A, met: (one: Shape) => void = () => {}): ReadonlyArray<string> => {
    const all: Array<string> = []
    const say: Each = (is, mark, name) => {
      if (mark === '@') all.push('@due')
      else if (is === null) all.push(`no ${name}`)
      else if (typeof is === 'boolean' && name !== '') all.push(is ? name : `!${name}`)
      else all.push(`${mark}${globalThis.String(Sealed.open(is))}`)
      return is
    }
    shape.copy(one, say, '', met)
    return all
  }
  return {
    cases: shape.cases,
    all: () => Array.map(shape.all(), (one) => copy(one, Sealed.open)),
    copy,
    words,
    /** The same for two that differ only in which ids and turns they hold. */
    kind: (one: A) => lines(renamed(words(one))),
    /** How it is kept: as JSON, and nothing in it that is not in its type. */
    write: (one: A) => Option.getOrElse(encode(one), () => refuse('it can not be written as JSON')),
    read: (text: string) => decode(text, { onExcessProperty: 'error' }),
  }
}
