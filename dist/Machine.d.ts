/** No unintended state: a machine is its types and a few functions, and every event is tried in every state. */
import * as Schema from 'effect/Schema';
import type { Due as ADue, Id as AnId, Runs, Turn as ATurn } from './Live.js';
export interface Tagged {
    readonly _tag: string;
}
/**
 * A machine without its types, for a page that can not carry Effect. Its test gives them: `prove({ ...door, state, event,
 * job })`. None of it can read a clock, a file or an id: the proof takes all of that away.
 */
export interface Plain<S, E extends Tagged, J, L extends string> extends Runs<S, E, J> {
    /** Every event that may do nothing here, always or for some of what it holds. One too many or too few is refused. */
    readonly ignores: (s: S) => ReadonlyArray<NoInfer<E>['_tag']>;
    /** The laws, each by what breaks it. */
    readonly breaks: Readonly<Record<L, (move: Move<S, E, J>) => boolean>>;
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
/** `state` is what it can be, `event` what can happen, `job` what is to be done about it, and `L` the names of the laws. */
export interface Machine<S, E extends Tagged, J, L extends string> extends Plain<S, E, J, L> {
    readonly state: Schema.Codec<S, unknown>;
    readonly event: Schema.Codec<E, unknown>;
    readonly job: Schema.Codec<J, unknown>;
}
/** One with `saved`: `kept` runs it. */
export type SavedMachine<S, E extends Tagged, J, L extends string> = Machine<S, E, J, L> & Required<Pick<Machine<S, E, J, L>, 'saved'>>;
export interface Move<S, E, J> {
    readonly from: S;
    readonly e: E;
    readonly to: S;
    readonly jobs: ReadonlyArray<J>;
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
export declare const Id: Schema.declare<AnId, AnId>;
export type Id = AnId;
export declare const Turn: Schema.declare<ATurn, ATurn>;
export type Turn = ATurn;
export declare const Due: Schema.declare<ADue, ADue>;
export type Due = ADue;
export {};
