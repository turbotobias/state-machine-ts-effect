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

import { Sealed, typed } from './Live.ts'
import { refuse } from './Machine.ts'

/** An id, a turn, a time; and any other word. */
type Mark = '#' | '~' | '@' | ''
/** Gives what to put in the place of what is there, in the field `name`. */
export type Each = (held: unknown, mark: Mark, name: string) => unknown
export interface Shape {
  readonly name: string
  /** What tells it from the others that it could be. */
  readonly look: string
  readonly size: (tried: Tried) => number
  readonly all: (tried: Tried) => ReadonlyArray<unknown>
  /** How many ids or turns it can hold at once. */
  readonly most: (mark: Mark) => number
  /** Every case there is in it. A yes or no is none. */
  readonly cases: ReadonlyArray<Shape>
  /** The same value, with `each` in place of every word, and nothing in it that can be changed. */
  readonly copy: (held: unknown, each: Each, name: string, met: (one: Shape) => void) => unknown
}

/** The ids and the turns that a value is tried with. */
export interface Tried {
  readonly ids: ReadonlyArray<string>
  readonly turns: ReadonlyArray<number>
}
const held = (mark: Mark, look: string, all: (tried: Tried) => ReadonlyArray<unknown>): Shape => ({
  name: 'an id',
  look,
  size: (tried) => all(tried).length,
  all,
  most: (of) => (of === mark ? 1 : 0),
  cases: [],
  copy: (one, each, name) => each(one, mark, name),
})
const HELD: Readonly<Record<string, Shape>> = {
  'typescript-machine/Id': held('#', 'string', ({ ids }) => ids),
  'typescript-machine/Turn': held('~', 'number', ({ turns }) => turns),
  'typescript-machine/Due': held('@', 'number', () => [0]),
}
const word = (is: SchemaAST.LiteralValue | null): Shape => ({
  ...held('', `${typeof is} (${globalThis.String(is)})`, () => [is]),
  name: globalThis.String(is),
})

const get = (one: unknown, name: string) =>
  Predicate.hasProperty(one, name) ? one[name] : undefined
const NOTHING: ReadonlyArray<object> = [{}]
const struct = (fields: ReadonlyArray<readonly [name: string, of: Shape]>): Shape => {
  const tag = Record.fromEntries(fields)['_tag']?.name ?? ''
  return {
    name: tag,
    look: `{${tag}}`,
    size: (tried) => Number.multiplyAll(Array.map(fields, ([, { size }]) => size(tried))),
    all: (tried) =>
      Array.reduce(fields, NOTHING, (all, [name, of]) =>
        Array.flatMap(all, (one) =>
          Array.map(of.all(tried), (value) => ({ ...one, [name]: value })),
        ),
      ),
    most: (mark) => Number.sumAll(Array.map(fields, ([, { most }]) => most(mark))),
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
    size: (tried) => Number.sumAll(Array.map(of, ({ size }) => size(tried))),
    all: (tried) => Array.flatMap(of, (one) => one.all(tried)),
    most: (mark) => Math.max(0, ...Array.map(of, ({ most }) => most(mark))),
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
const shape_of = (what: string, schema: Schema.Constraint): Shape => {
  const endless = `${what} holds a number or a text with no end: name what it can be, with Schema.Literals`
  const known = new Map<SchemaAST.AST, ReadonlyArray<Shape>>()
  const read = (ast: SchemaAST.AST): ReadonlyArray<Shape> => {
    const shapes = known.get(ast) ?? any_of(ast)
    known.set(ast, shapes)
    return shapes
  }
  const one = (ast: SchemaAST.AST): Shape => {
    const [first, ...others] = read(ast)
    const lone = others.length === 0 ? first : undefined
    // With a tag it is one of a kind, even when it is the only one.
    const tagged = String.startsWith('{')(lone?.look ?? '') && lone?.look !== '{}'
    return lone === undefined || tagged ? union(what, read(ast)) : lone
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
  return one(Schema.toType(schema).ast)
}

export const is_id = String.startsWith('#')
export const is_turn = String.startsWith('~')
export const lines = Array.join('\n')
export const numbered =
  (mark: Mark, order: Order.Order<string>) => (all: ReadonlyArray<string>) => {
    const is = String.startsWith(mark)
    const held = Array.sort(Array.dedupe(Array.filter(all, is)), order)
    return Array.map(all, (one) => (is(one) ? `${mark}${held.indexOf(one) + 1}` : one))
  }
/** The same for two that differ only in which ids they hold: they are told apart by which comes first. */
export const same_ids = numbered('#', () => 0)
export const age = Order.mapInput(Number.Order, (one: string) =>
  globalThis.Number(String.slice(1)(one)),
)
/** And turns by which is older. */
export const renamed = flow(same_ids, numbered('~', age))
/** For people: without what is not so. */
export const said = (all: ReadonlyArray<string>): string =>
  Array.join(Array.filter(all, Predicate.not(String.startsWith('!'))), ' ')

/** All that is asked of a type. */
export type Type<A> = ReturnType<typeof type_of<A>>
export const type_of = <A>(what: string, schema: Schema.Codec<A, unknown>) => {
  const shape = shape_of(what, schema)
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
    size: shape.size,
    /** Every value there is, with these ids and turns in it. */
    all: (tried: Tried, most: number) =>
      shape.size(tried) > most
        ? refuse(`${what} can be more than ${most} things: too much at once`)
        : Array.map(shape.all(tried), (one) => copy(one, Sealed.open)),
    most: shape.most,
    copy,
    words,
    /** The same for two that differ only in which ids and turns they hold. */
    kind: (one: A) => lines(renamed(words(one))),
    /** How it is kept: as JSON, and nothing in it that is not in its type. */
    write: (one: A) => Option.getOrElse(encode(one), () => refuse('it can not be written as JSON')),
    read: (text: string) => decode(text, { onExcessProperty: 'error' }),
  }
}
