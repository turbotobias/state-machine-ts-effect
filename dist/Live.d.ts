/**
 * A machine at work, with nothing of Effect in it: `next` for one step, `live` for one that runs by itself. A page that can
 * not carry Effect loads this file alone.
 */
import type * as Newtype from 'effect/Newtype';
/** Says which one. In a machine it is the same as another, or not: `===`. */
export interface Id extends Newtype.Newtype<'state-machine/Id', string> {
}
/** Says which came first. In a machine it is newer than another, or not: `newer`. */
export interface Turn extends Newtype.Newtype<'state-machine/Turn', number> {
}
/** A time it waits for. A machine keeps it and hands it on. */
export interface Due extends Newtype.Newtype<'state-machine/Due', number> {
}
/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is told of. */
export declare class Sealed {
    #private;
    constructor(held: unknown, looked: () => never);
    [Symbol.toPrimitive](): never;
    static readonly open: (held: unknown) => unknown;
}
export declare const is_id: (held: unknown) => held is Id;
export declare const is_turn: (held: unknown) => held is Turn;
export declare const is_due: (held: unknown) => held is Due;
export declare const typed: <A>(is: (held: unknown) => held is A, held: unknown) => A;
/** Not for a machine. */
export declare const number_of: (held: Turn | Due) => number;
export declare const id: (text: string) => Id;
export declare const turn: (n: number) => Turn;
/** `ms` since 1970. */
export declare const at: (ms: number) => Due;
/** Only at the edges: a machine that asks is refused. */
export declare const text: (held: Id) => string;
/** Only at the edges. Of a time it is the ms since 1970. */
export declare const number: (held: Turn | Due) => number;
export declare const newer: (a: Turn, b: Turn) => boolean;
export declare const later: (a: Due, b: Due) => Due;
declare const UNITS: {
    milli: number;
    second: number;
    minute: number;
    hour: number;
    day: number;
};
type Unit = keyof typeof UNITS;
/** A number is ms. */
export type Time = number | `${number} ${Unit | `${Unit}s`}`;
export declare const ms_of: (time: Time) => number;
export interface Now {
    readonly plus: (time: Time) => Due;
}
/** Proves it, where that is still to be done. */
export declare const SURE: unique symbol;
/** The part of a machine that runs. */
export interface Runs<S, E, J> {
    readonly start: S;
    /** What it is after `e`. What is to be done goes into `jobs`, in order. */
    readonly on: (s: S, e: E, now: Now, jobs: Array<J>) => S;
    /** The times it waits for, and the event that comes at each. */
    readonly due?: (s: S) => ReadonlyArray<readonly [Due, E]>;
    readonly [SURE]?: () => void;
}
/** What comes first of all that it waits for. */
export declare const first_due: <S, E, J>(m: Runs<S, E, J>, s: S) => readonly [Due, E] | undefined;
/** What it is when everything that has come by `now` was told, one after the other. */
export declare const come_to: <S, E, J>(m: Runs<S, E, J>, from: S, now: number, tell: (s: S, e: E) => S) => S;
/**
 * One step, for whoever keeps it himself: all whose time has come by `now` (ms since 1970), in order, and then what it is
 * `told`. Gives the jobs to do, and when to call it again.
 */
export declare const next: <S, E, J>(m: Runs<S, E, J>, from: S, now: number, ...told: ReadonlyArray<E>) => {
    state: S;
    jobs: ReadonlyArray<J>;
    due: number | undefined;
};
/** Where the time comes from. `wait` runs that once, after so many ms, and gives what stops it. */
export interface Hands {
    readonly now: () => number;
    readonly wait: (ms: number, run: () => void) => () => void;
}
/** One that runs. Only its events change it. */
export type Live<S, E> = ReturnType<typeof live<S, E, unknown>>;
/**
 * One that runs in a page or a program. It wakes by itself when its time comes, and hands out its jobs one after the other:
 * `work` does one, or starts it. What comes of it is an event: `hear` it.
 */
export declare const live: <S, E, J>(m: Runs<S, E, J>, work: (job: J) => void, { from, hands }?: {
    readonly from?: S;
    readonly hands?: Hands;
}) => {
    readonly state: S;
    hear: (e: E) => void;
    /** All whose time has come. It does that by itself, until it is stopped: then this starts it again. */
    wake: () => void;
    /** It wakes no more by itself. */
    stop: () => void;
    /** Runs `see` after each change, and gives what ends that: `useSyncExternalStore(it.subscribe, () => it.state)`. */
    subscribe: (see: () => void) => () => undefined;
};
export {};
