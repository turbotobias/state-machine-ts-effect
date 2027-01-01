import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import type { SavedMachine, Tagged } from './Machine.js';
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
/** How a state is kept: as JSON. */
export declare const write: <S>({ state }: {
    readonly state: Schema.Codec<S, unknown>;
}, s: S) => string;
/** What was kept, when it is a state of this machine and nothing else. */
export declare const read: <S>({ state }: {
    readonly state: Schema.Codec<S, unknown>;
}, text: string) => Option.Option<S>;
/** Every one of a machine that is saved, by its id. */
export declare const kept: <S, E extends Tagged, J, L extends string>(m: SavedMachine<S, E, J, L>) => {
    /** A new one, saved. Says whether there was none by that id. */
    create: (id: string) => Effect.Effect<boolean, Down, import("./Rows.ts").Rows>;
    send: (id: string, e: E) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    look: (id: string) => Effect.Effect<S, Down | Missing | Unknown, import("./Rows.ts").Rows>;
    /**
     * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
     * that comes of it, if any does. That it is done is saved with that event, or not at all. When it fails, or takes more
     * than a minute, it is done again with the same `key`, which no other job has: give that to whoever does it. What can
     * not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose job
     * should not wait for that.
     */
    tick: <X, R>(work: (id: string, job: J, key: string) => Effect.Effect<E | void, X, R>) => Effect.Effect<undefined, Down | Undone, R | import("./Rows.ts").Rows>;
};
/** One that is saved. */
export type Kept<S, E extends Tagged, J> = ReturnType<typeof kept<S, E, J, string>>;
export {};
