/** What a type can hold, read from its schema: every value of it, and each value in words. */
import * as Array from 'effect/Array';
import { flow } from 'effect/Function';
import * as Number from 'effect/Number';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Record from 'effect/Record';
import * as Schema from 'effect/Schema';
import * as String from 'effect/String';
import { Sealed, typed } from './Live.js';
import { refuse } from './Machine.js';
const held = (mark, look, all) => ({
    name: 'an id',
    look,
    size: (tried) => all(tried).length,
    all,
    most: (of) => (of === mark ? 1 : 0),
    cases: [],
    copy: (one, each, name) => each(one, mark, name),
});
const HELD = {
    'typescript-machine/Id': held('#', 'string', ({ ids }) => ids),
    'typescript-machine/Turn': held('~', 'number', ({ turns }) => turns),
    'typescript-machine/Due': held('@', 'number', () => [0]),
};
const word = (is) => ({
    ...held('', `${typeof is} (${globalThis.String(is)})`, () => [is]),
    name: globalThis.String(is),
});
const get = (one, name) => Predicate.hasProperty(one, name) ? one[name] : undefined;
const NOTHING = [{}];
const struct = (fields) => {
    const tag = Record.fromEntries(fields)['_tag']?.name ?? '';
    return {
        name: tag,
        look: `{${tag}}`,
        size: (tried) => Number.multiplyAll(Array.map(fields, ([, { size }]) => size(tried))),
        all: (tried) => Array.reduce(fields, NOTHING, (all, [name, of]) => Array.flatMap(all, (one) => Array.map(of.all(tried), (value) => ({ ...one, [name]: value })))),
        most: (mark) => Number.sumAll(Array.map(fields, ([, { most }]) => most(mark))),
        cases: Array.flatMap(fields, ([, { cases }]) => cases),
        copy: (one, each, _, met) => {
            const copied = Array.map(fields, ([name, of]) => [name, of.copy(get(one, name), each, name, met)]);
            return Object.freeze(Record.fromEntries(copied));
        },
    };
};
const looks = (one) => {
    const is = Sealed.open(one);
    return Predicate.isObject(is)
        ? [`{${globalThis.String(get(is, '_tag') ?? '')}}`]
        : [typeof is, `${typeof is} (${globalThis.String(is)})`];
};
const union = (what, of) => {
    // A word is `string (it)`, so any text looks like it too.
    const twice = Array.some(of, (a, i) => Array.some(of, (b, j) => i !== j && String.startsWith(`${b.look} `)(`${a.look} `)));
    if (twice)
        refuse(`${what} holds one of two that look the same: give each a _tag of its own`);
    return {
        name: '',
        look: '',
        size: (tried) => Number.sumAll(Array.map(of, ({ size }) => size(tried))),
        all: (tried) => Array.flatMap(of, (one) => one.all(tried)),
        most: (mark) => Math.max(0, ...Array.map(of, ({ most }) => most(mark))),
        cases: Array.flatMap(of, (one) => String.startsWith('boolean')(one.look) ? [] : [one, ...one.cases]),
        copy: (one, each, name, met) => {
            const is = Array.findFirst(of, ({ look }) => looks(one).includes(look));
            if (Option.isNone(is))
                return refuse(`${globalThis.String(Sealed.open(one))} is nothing that it can be`);
            met(is.value);
            return is.value.copy(one, each, name, met);
        },
    };
};
/** `what` is a state, an event or a job. */
const shape_of = (what, schema) => {
    const endless = `${what} holds a number or a text with no end: name what it can be, with Schema.Literals`;
    const known = new Map();
    const read = (ast) => {
        const shapes = known.get(ast) ?? any_of(ast);
        known.set(ast, shapes);
        return shapes;
    };
    const one = (ast) => {
        const [first, ...others] = read(ast);
        const lone = others.length === 0 ? first : undefined;
        // With a tag it is one of a kind, even when it is the only one.
        const tagged = String.startsWith('{')(lone?.look ?? '') && lone?.look !== '{}';
        return lone === undefined || tagged ? union(what, read(ast)) : lone;
    };
    const any_of = (ast) => {
        if (ast.checks !== undefined)
            return refuse(`${what} has a check in its type: name what it can be, or say it in a law`);
        switch (ast._tag) {
            case 'Never':
                return [];
            case 'Null':
                return [word(null)];
            case 'Literal':
                return [word(ast.literal)];
            case 'Boolean':
                return [word(false), word(true)];
            case 'Union':
                return Array.flatMap(ast.types, read);
            case 'Objects': {
                const fields = ast.propertySignatures;
                const may_miss = Array.some(fields, ({ type }) => type.context?.isOptional === true);
                if (may_miss || ast.indexSignatures.length > 0)
                    refuse(`${what} holds a key that may be missing: name the two cases, or use Schema.NullOr`);
                return [struct(Array.map(fields, ({ name, type }) => [globalThis.String(name), one(type)]))];
            }
            case 'Declaration':
                return [HELD[globalThis.String(ast.annotations?.['identifier'])] ?? refuse(endless)];
            default:
                return refuse(endless);
        }
    };
    return one(Schema.toType(schema).ast);
};
export const is_id = String.startsWith('#');
export const is_turn = String.startsWith('~');
export const lines = Array.join('\n');
export const numbered = (mark, order) => (all) => {
    const is = String.startsWith(mark);
    const held = Array.sort(Array.dedupe(Array.filter(all, is)), order);
    return Array.map(all, (one) => (is(one) ? `${mark}${held.indexOf(one) + 1}` : one));
};
/** The same for two that differ only in which ids they hold: they are told apart by which comes first. */
export const same_ids = numbered('#', () => 0);
export const age = Order.mapInput(Number.Order, (one) => globalThis.Number(String.slice(1)(one)));
/** And turns by which is older. */
export const renamed = flow(same_ids, numbered('~', age));
/** For people: without what is not so. */
export const said = (all) => Array.join(Array.filter(all, Predicate.not(String.startsWith('!'))), ' ');
export const type_of = (what, schema) => {
    const shape = shape_of(what, schema);
    const codec = Schema.fromJsonString(schema);
    const [encode, decode] = [Schema.encodeOption(codec), Schema.decodeOption(codec)];
    const copy = (one, each) => typed(Schema.is(schema), shape.copy(one, each, '', () => { }));
    /**
     * `Held`, `@due`, `Asked`, `#a`, `!again`: every value says as many words as another in the same case, so that two
     * that differ never say the same. `met` is told each case it is in.
     */
    const words = (one, met = () => { }) => {
        const all = [];
        const say = (is, mark, name) => {
            if (mark === '@')
                all.push('@due');
            else if (is === null)
                all.push(`no ${name}`);
            else if (typeof is === 'boolean' && name !== '')
                all.push(is ? name : `!${name}`);
            else
                all.push(`${mark}${globalThis.String(Sealed.open(is))}`);
            return is;
        };
        shape.copy(one, say, '', met);
        return all;
    };
    return {
        cases: shape.cases,
        size: shape.size,
        /** Every value there is, with these ids and turns in it. */
        all: (tried, most) => shape.size(tried) > most
            ? refuse(`${what} can be more than ${most} things: too much at once`)
            : Array.map(shape.all(tried), (one) => copy(one, Sealed.open)),
        most: shape.most,
        copy,
        words,
        /** The same for two that differ only in which ids and turns they hold. */
        kind: (one) => lines(renamed(words(one))),
        /** How it is kept: as JSON, and nothing in it that is not in its type. */
        write: (one) => Option.getOrElse(encode(one), () => refuse('it can not be written as JSON')),
        read: (text) => decode(text, { onExcessProperty: 'error' }),
    };
};
