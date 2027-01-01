/** No unintended state: a machine is its types and a few functions, and every event is tried in every state. */
import * as Schema from 'effect/Schema';
import { is_due, is_id, is_turn } from './Live.js';
/** What is wrong with it, and the shortest way there. */
export class Wrong extends Schema.TaggedError()('Wrong', {
    message: Schema.String,
}) {
}
export const refuse = (message) => {
    throw Wrong.make({ message });
};
export const wrong_of = (cause) => Schema.is(Wrong)(cause) ? cause : Wrong.make({ message: `it throws ${String(cause)}` });
export const looks_at = (what) => refuse(`it looks at ${what}, and only what it is told may count`);
const opaque = (identifier, is) => Schema.declare(is, { identifier });
export const Id = opaque('typescript-machine/Id', is_id);
export const Turn = opaque('typescript-machine/Turn', is_turn);
export const Due = opaque('typescript-machine/Due', is_due);
