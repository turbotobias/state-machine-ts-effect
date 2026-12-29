import * as Effect from 'effect/Effect';
import type { Machine, Tagged } from './Machine.js';
/**
 * Everything there is, from `starts` and on, the nearest first. `next` says what each leads to, or refuses it: then the
 * steps that led there are told.
 */
export declare const explore: <N>(starts: ReadonlyArray<N>, key: (node: N) => string, next: (node: N) => ReadonlyArray<readonly [step: string, to: N]>) => ReadonlyArray<N>;
/** What Blood's compiler refuses, taken away for as long as `run` takes: nothing else runs meanwhile. */
export declare const alone: <A>(run: () => A) => A;
/** Tries every event in every state it can come to. Throws `Wrong`, or gives every move there is. */
export declare const proof_of: <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => string;
/**
 * Tries every event in every state it can come to, in a test. Fails with what is wrong and the shortest way there, or gives
 * every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`: keep them in the
 * test, one on each line, so that a change to one is seen.
 */
export declare const prove: <S, E extends Tagged, J, L extends string>(m: Machine<S, E, J, L>) => Effect.Effect<string, import("./Machine.ts").Wrong, never>;
/** Checks the types of a machine. Anywhere but in production it is proved too, the first time that it runs. */
export declare const make: <const S, const E extends Tagged, J, L extends string, M>(m: M & Machine<S, E, J, L>) => M & Machine<S, E, J, L>;
