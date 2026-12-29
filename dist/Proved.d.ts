import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { Wrong } from './Machine.js';
import type { Machine, Tagged } from './Machine.js';
import { Down } from './Rows.js';
declare const Missing_base: Schema.Class<Missing, Schema.TaggedStruct<"Missing", {
    readonly id: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** There is no row by that id. */
export declare class Missing extends Missing_base {
}
declare const Unknown_base: Schema.Class<Unknown, Schema.TaggedStruct<"Unknown", {
    readonly text: Schema.String;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** That is nothing that this machine can be, or can owe. */
export declare class Unknown extends Unknown_base {
}
declare const Undone_base: Schema.Class<Undone, Schema.TaggedStruct<"Undone", {
    readonly left: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly what: Schema.String;
        readonly why: Schema.Defect;
    }>>;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** What is still to do, and why. Each comes again in a minute. */
export declare class Undone extends Undone_base {
}
declare const PROVED: unique symbol;
/** What a machine that was proved can do. `prove` alone makes it. */
export type Proved<S, E extends Tagged, J> = ReturnType<typeof proved<S, E, J, string>>;
/** One that runs. Only its events change it. */
export type Held<S, E extends Tagged, J> = ReturnType<Proved<S, E, J>['hold']>;
/** Tries every event in every state it can come to. Do it once, where the program starts, and in a test. */
export declare const prove: <const S, const E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => Effect.Effect<{
    [PROVED]: boolean;
    /**
     * Every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`. Keep it
     * in the test, one on each line, so that a change to one is seen.
     */
    moves: string;
    hold: () => {
        readonly state: S;
        /** When to call `wake`, in ms since 1970. */
        readonly due: Option.Option<number>;
        /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
        hear: (e: E) => Effect.Effect<readonly J[], never, never>;
        /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
        wake: Effect.Effect<readonly J[], never, never>;
    };
    text: (held: {
        readonly state: S;
    }) => string;
    /** One that was kept as text, when it is something this machine can be. */
    open: (text: string) => Effect.Effect<{
        readonly state: S;
        /** When to call `wake`, in ms since 1970. */
        readonly due: Option.Option<number>;
        /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
        hear: (e: E) => Effect.Effect<readonly J[], never, never>;
        /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
        wake: Effect.Effect<readonly J[], never, never>;
    }, Unknown, never>;
    /** A new one, saved. Says whether there was none by that id. */
    create: (id: string) => Effect.Effect<boolean, Down, import("./Rows.ts").Rows>;
    send: (id: string, e: E) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    look: (id: string) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    /**
     * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
     * that comes of it, if any does. When it fails, nobody knows, and it is done again: so give its id to whoever does it.
     * What can not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose
     * job should not wait for that.
     */
    tick: <X, R>(work: (id: string, job: J) => Effect.Effect<void | E, X, R>) => Effect.Effect<undefined, Down | Undone, R | import("./Rows.ts").Rows>;
}, Wrong, never>;
declare const proved: <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
    [PROVED]: boolean;
    /**
     * Every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`. Keep it
     * in the test, one on each line, so that a change to one is seen.
     */
    moves: string;
    hold: () => {
        readonly state: S;
        /** When to call `wake`, in ms since 1970. */
        readonly due: Option.Option<number>;
        /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
        hear: (e: E) => Effect.Effect<readonly J[], never, never>;
        /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
        wake: Effect.Effect<readonly J[], never, never>;
    };
    text: (held: {
        readonly state: S;
    }) => string;
    /** One that was kept as text, when it is something this machine can be. */
    open: (text: string) => Effect.Effect<{
        readonly state: S;
        /** When to call `wake`, in ms since 1970. */
        readonly due: Option.Option<number>;
        /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
        hear: (e: E) => Effect.Effect<readonly J[], never, never>;
        /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
        wake: Effect.Effect<readonly J[], never, never>;
    }, Unknown, never>;
    /** A new one, saved. Says whether there was none by that id. */
    create: (id: string) => Effect.Effect<boolean, Down, import("./Rows.ts").Rows>;
    send: (id: string, e: E) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    look: (id: string) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    /**
     * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
     * that comes of it, if any does. When it fails, nobody knows, and it is done again: so give its id to whoever does it.
     * What can not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose
     * job should not wait for that.
     */
    tick: <X, R>(work: (id: string, job: J) => Effect.Effect<E | void, X, R>) => Effect.Effect<undefined, Down | Undone, R | import("./Rows.ts").Rows>;
};
export {};
