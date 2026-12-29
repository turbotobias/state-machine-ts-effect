import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import type * as Newtype from 'effect/Newtype';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
export interface Tagged {
    readonly _tag: string;
}
/**
 * `state` is what it can be, `event` what can happen, `job` what is to be done about it, and `L` the names of the laws.
 * None of it can read a clock, a file or an id: the proof takes all of that away.
 */
export interface Machine<S, E extends Tagged, J, L extends string> {
    readonly state: Schema.Codec<S, unknown>;
    readonly event: Schema.Codec<E, unknown>;
    readonly job: Schema.Codec<J, unknown>;
    readonly start: NoInfer<S>;
    /** What it is after `e`. What is to be done goes into `jobs`, in order. */
    readonly on: (s: S, e: E, now: Now, jobs: Array<J>) => S;
    /** Every event that can change nothing here, whatever it holds. One too many or too few is refused. */
    readonly ignores: (s: S) => ReadonlyArray<NoInfer<E>['_tag']>;
    /** The laws, each by what breaks it. */
    readonly breaks: Readonly<Record<L, (move: Move<S, E, J>) => boolean>>;
    /** The times it waits for, and the event that comes at each. */
    readonly due?: (s: S) => ReadonlyArray<readonly [Due, E]>;
    /** Whether it may stay like this for good. */
    readonly ends?: (s: S) => boolean;
    /**
     * What outlives the program: the name of its tables, and one of every kind of state and of job that was ever written
     * there. All of them have to open, now and later: only add to these.
     */
    readonly saved?: {
        readonly table: string;
        readonly states: ReadonlyArray<Schema.Json>;
        readonly jobs: ReadonlyArray<Schema.Json>;
    };
}
export interface Move<S, E, J> {
    readonly from: S;
    readonly e: E;
    readonly to: S;
    readonly jobs: ReadonlyArray<J>;
}
export interface Now {
    readonly plus: (time: Duration.Input) => Due;
}
declare const Wrong_base: Schema.Class<Wrong, Schema.TaggedStruct<"Wrong", {
    readonly message: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** What is wrong with it, and the shortest way there. */
export declare class Wrong extends Wrong_base {
}
export declare const refuse: (message: string) => never;
export declare const wrong_of: (cause: unknown) => Wrong;
export declare const looks_at: (what: string) => never;
/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is refused. */
export declare class Sealed {
    #private;
    constructor(held: unknown);
    [Symbol.toPrimitive](): never;
    static readonly open: (held: unknown) => unknown;
}
export declare const typed: <A>(is: (held: unknown) => held is A, held: unknown) => A;
/** Says which one. In a machine it is the same as another, or not: `===`. */
export interface Id extends Newtype.Newtype<'state-machine/Id', string> {
}
export declare const Id: Schema.declare<Id, Id>;
export declare const id: (text: string) => Id;
/** Only at the edges: a machine can not run an Effect. */
export declare const text: (held: Id) => Effect.Effect<string>;
/** Says which came first. In a machine it is newer than another, or not: `newer`. */
export interface Turn extends Newtype.Newtype<'state-machine/Turn', number> {
}
export declare const Turn: Schema.declare<Turn, Turn>;
export declare const turn: (n: number) => Turn;
export declare const number_of: (held: Turn | Due) => number;
export declare const newer: (a: Turn, b: Turn) => boolean;
export declare const number: (held: Turn) => Effect.Effect<number>;
/** A time it waits for. A machine keeps it and hands it on. */
export interface Due extends Newtype.Newtype<'state-machine/Due', number> {
}
export declare const Due: Schema.declare<Due, Due>;
/** `ms` since 1970. */
export declare const at: (ms: number) => Due;
export declare const later: (a: Due, b: Due) => Due;
/** What comes first of all that it waits for. */
export declare const first_due: <S, E extends Tagged, J>(m: Machine<S, E, J, string>, s: S) => Option.Option<readonly [Due, E]>;
/** What it is when everything that has come by `now` was told, one after the other. */
export declare const come_to: <S, E extends Tagged, J>(m: Machine<S, E, J, string>, from: S, now: number, tell: (s: S, e: E) => S) => S;
export {};
