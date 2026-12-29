/** No unintended state: a machine is its types and a few functions, and only one that is proved can run. */
import * as Array from 'effect/Array';
import * as Effect from 'effect/Effect';
import * as Number from 'effect/Number';
import * as Option from 'effect/Option';
import * as Order from 'effect/Order';
import * as Predicate from 'effect/Predicate';
import * as Schema from 'effect/Schema';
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
/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is refused. */
export class Sealed {
    #held;
    constructor(held) {
        this.#held = held;
    }
    [Symbol.toPrimitive]() {
        return looks_at('what an id, a turn or a time holds');
    }
    static open = (held) => (held instanceof Sealed ? held.#held : held);
}
const opaque = (identifier, is) => Schema.declare((held) => held instanceof Sealed || is(held), { identifier });
const whole = (held) => globalThis.Number.isSafeInteger(held);
export const typed = (is, held) => is(held) ? held : refuse(`${String(held)} is not of the type that it has to be`);
export const Id = opaque('state-machine/Id', Predicate.isString);
export const id = (text) => typed(Schema.is(Id), text);
/** Only at the edges: a machine can not run an Effect. */
export const text = (held) => Effect.sync(() => typed(Predicate.isString, Sealed.open(held)));
export const Turn = opaque('state-machine/Turn', whole);
export const turn = (n) => typed(Schema.is(Turn), n);
export const number_of = (held) => typed(whole, Sealed.open(held));
export const newer = (a, b) => number_of(a) > number_of(b);
export const number = (held) => Effect.sync(() => number_of(held));
export const Due = opaque('state-machine/Due', whole);
/** `ms` since 1970. */
export const at = (ms) => typed(Schema.is(Due), ms);
export const later = (a, b) => (number_of(a) < number_of(b) ? b : a);
const by_time = Order.mapInput(Number.Order, ([due]) => number_of(due));
/** What comes first of all that it waits for. */
export const first_due = (m, s) => Array.head(Array.sort(m.due?.(s) ?? [], by_time));
/** What it is when everything that has come by `now` was told, one after the other. */
export const come_to = (m, from, now, tell) => {
    const next = Option.filter(first_due(m, from), ([time]) => number_of(time) <= now);
    return Option.isNone(next) ? from : come_to(m, tell(from, next.value[1]), now, tell);
};
