import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
declare const Down_base: Schema.Class<Down, Schema.TaggedStruct<"Down", {
    readonly cause: Schema.Defect;
}>, import("effect/Cause").YieldableError & {
    readonly brand: unique symbol;
}>;
/** It was not reached, or its answer was lost. Look before you tell it again: it may have been saved. */
export declare class Down extends Down_base {
}
/** Only these letters are ever a part of a statement. Everything else is bound. */
export declare const Table: Schema.brand<Schema.String, "Table">;
export type Table = typeof Table.Type;
export declare const table_of: (name: string) => Table;
type Value = string | number | null;
type Ask = readonly [sql: string, ...values: ReadonlyArray<Value>];
type Said = ReadonlyArray<ReadonlyArray<unknown>>;
/** Runs all of them in one transaction, in order, and gives the rows of each. They are all about that table. */
type Run = (table: Table, all: ReadonlyArray<Ask>) => Effect.Effect<Said, Down>;
declare const Rows_base: Context.ServiceClass<Rows, "typescript-machine/Rows", {
    readonly run: Run;
}>;
/** Where rows are. */
export declare class Rows extends Rows_base {
}
/** SQLite in the program itself, of Node or of Bun: `sqlite(new DatabaseSync('rows.db'))`, or `':memory:'` in a test. */
export declare const sqlite: (db: {
    readonly exec: (sql: string) => unknown;
    readonly prepare: (sql: string) => {
        readonly all: (...values: Array<Value>) => ReadonlyArray<unknown>;
    };
}) => Layer.Layer<Rows, never, never>;
/** Cloudflare's D1: `d1(env.DB)`. Call `tick` from a cron. */
export declare const d1: <A>(db: {
    readonly prepare: (sql: string) => {
        readonly bind: (...values: Array<Value>) => A;
    };
    readonly batch: (all: Array<A>) => Promise<ReadonlyArray<{
        readonly results: ReadonlyArray<unknown>;
    }>>;
}) => Layer.Layer<Rows, never, never>;
/**
 * A Durable Object: `durable(ctx.storage)`. It sets the alarm by itself, for whatever is due first, and never later than it
 * was. Call `tick` in `alarm()`, for each machine that is saved there.
 */
export declare const durable: (storage: {
    readonly sql: {
        readonly exec: (sql: string, ...values: Array<Value>) => Iterable<unknown>;
    };
    readonly transaction: <A>(run: () => Promise<A>) => Promise<A>;
    readonly getAlarm: () => Promise<number | null>;
    readonly setAlarm: (at: number) => Promise<void>;
}) => Layer.Layer<Rows, never, never>;
/** What is kept of one machine. Each of these is one transaction. */
export declare const kept: (t: string & import("effect/Brand").Brand<"Table">) => Effect.Effect<{
    read: (id: string) => Effect.Effect<Option.Option<{
        readonly revision: number;
        readonly row: string;
    }>, Down, never>;
    /**
     * Writes the row, adds the jobs, and takes away the one that this is the answer of, when the row is still as it was read:
     * none, or that revision. Says whether it did.
     */
    save: (id: string, was: Option.Option<number>, row: string, due: Option.Option<number>, jobs: ReadonlyArray<string>, did: Option.Option<number>) => Effect.Effect<boolean, Down, never>;
    /** The row, and then the job, whose time came first. Nobody else gets it before `again`. */
    late: (now: number, again: number) => Effect.Effect<Option.Option<{
        readonly id: string;
    }>, Down, never>;
    take: (now: number, again: number) => Effect.Effect<Option.Option<{
        readonly n: number;
        readonly key: string;
        readonly id: string;
        readonly job: string;
    }>, Down, never>;
    done: (n: number) => Effect.Effect<(readonly unknown[])[], Down, never>;
}, never, Rows>;
export {};
