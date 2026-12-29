import * as Option from 'effect/Option';
import type { Machine, Tagged } from './Machine.js';
import type { Each, Shape } from './Shape.js';
/**
 * Everything there is, from `starts` and on, the nearest first. `next` says what each leads to, or refuses it: then the
 * steps that led there are told.
 */
export declare const explore: <N>(starts: ReadonlyArray<N>, key: (node: N) => string, next: (node: N) => ReadonlyArray<readonly [step: string, to: N]>) => ReadonlyArray<N>;
/** What Blood's compiler refuses, taken away for as long as `run` takes: nothing else runs meanwhile. */
export declare const alone: <A>(run: () => A) => A;
/** Tries every event in every state it can come to. Throws `Wrong`. What it leaves is all that a program needs. */
export declare const proof_of: <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => {
    ask: (s: S, e: E, ms: number, each: Each) => {
        to: S;
        jobs: J[];
    };
    state: {
        cases: readonly Shape[];
        all: () => S[];
        copy: (one: unknown, each: Each) => S;
        words: (one: S, met?: (one: Shape) => void) => ReadonlyArray<string>;
        kind: (one: S) => string;
        write: (one: S) => string;
        read: (text: string) => Option.Option<S>;
    };
    job: {
        cases: readonly Shape[];
        all: () => J[];
        copy: (one: unknown, each: Each) => J;
        words: (one: J, met?: (one: Shape) => void) => ReadonlyArray<string>;
        kind: (one: J) => string;
        write: (one: J) => string;
        read: (text: string) => Option.Option<J>;
    };
    table: (string & import("effect/Brand").Brand<"Table">) | undefined;
    kinds: Set<string>;
    moves: string;
};
