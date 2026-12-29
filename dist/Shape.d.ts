import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Schema from 'effect/Schema';
/** An id, a turn, a time; and any other word. */
type Mark = '#' | '~' | '@' | '';
/** Gives what to put in the place of what is there, in the field `name`. */
export type Each = (held: unknown, mark: Mark, name: string) => unknown;
export interface Shape {
    readonly name: string;
    /** What tells it from the others that it could be. */
    readonly look: string;
    readonly size: (tried: Tried) => number;
    readonly all: (tried: Tried) => ReadonlyArray<unknown>;
    /** How many ids or turns it can hold at once. */
    readonly most: (mark: Mark) => number;
    /** Every case there is in it. A yes or no is none. */
    readonly cases: ReadonlyArray<Shape>;
    /** The same value, with `each` in place of every word, and nothing in it that can be changed. */
    readonly copy: (held: unknown, each: Each, name: string, met: (one: Shape) => void) => unknown;
}
/** The ids and the turns that a value is tried with. */
export interface Tried {
    readonly ids: ReadonlyArray<string>;
    readonly turns: ReadonlyArray<number>;
}
export declare const is_id: (self: string) => boolean;
export declare const is_turn: (self: string) => boolean;
export declare const lines: (self: Iterable<string>) => string;
export declare const numbered: (mark: Mark, order: Order.Order<string>) => (all: ReadonlyArray<string>) => string[];
/** The same for two that differ only in which ids they hold: they are told apart by which comes first. */
export declare const same_ids: (all: ReadonlyArray<string>) => string[];
export declare const age: Order.Order<string>;
/** And turns by which is older. */
export declare const renamed: (all: readonly string[]) => string[];
/** For people: without what is not so. */
export declare const said: (all: ReadonlyArray<string>) => string;
/** All that is asked of a type. */
export type Type<A> = ReturnType<typeof type_of<A>>;
export declare const type_of: <A>(what: string, schema: Schema.Codec<A, unknown>) => {
    cases: readonly Shape[];
    size: (tried: Tried) => number;
    /** Every value there is, with these ids and turns in it. */
    all: (tried: Tried, most: number) => A[];
    most: (mark: Mark) => number;
    copy: (one: unknown, each: Each) => A;
    words: (one: A, met?: (one: Shape) => void) => ReadonlyArray<string>;
    /** The same for two that differ only in which ids and turns they hold. */
    kind: (one: A) => string;
    /** How it is kept: as JSON, and nothing in it that is not in its type. */
    write: (one: A) => string;
    read: (text: string) => Option.Option<A>;
};
export {};
