/** What a machine that was proved can do: run here, or be saved and run anywhere. */
import * as Array from 'effect/Array';
import * as Clock from 'effect/Clock';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { come_to, first_due, number_of, Sealed, Wrong, wrong_of } from './Machine.js';
import { alone, proof_of } from './Prove.js';
import { Down, kept } from './Rows.js';
/** There is no row by that id. */
export class Missing extends Schema.TaggedError()('Missing', { id: Schema.String }) {
}
/** That is nothing that this machine can be, or can owe. */
export class Unknown extends Schema.TaggedError()('Unknown', { text: Schema.String }) {
}
const Left = Schema.Struct({ id: Schema.String, what: Schema.String, why: Schema.Defect() });
/** What is still to do, and why. Each comes again in a minute. */
export class Undone extends Schema.TaggedError()('Undone', { left: Schema.Array(Left) }) {
}
const MINUTE = Duration.toMillis(Duration.minutes(1));
const TRIES = 20;
const PROVED = Symbol('proved');
/** Tries every event in every state it can come to. Do it once, where the program starts, and in a test. */
export const prove = (m) => Effect.try({ try: () => alone(() => proved(m)), catch: wrong_of });
const proved = (m) => {
    const { ask, state, job, table, kinds, moves } = proof_of(m);
    const due = (at) => Option.map(first_due(m, at), ([time]) => number_of(time));
    const known = (at) => kinds.has(state.kind(at));
    /** The one place where a machine moves. What was not proved does not happen: it stops here, before anything is kept. */
    const run = (from, e, now) => {
        const jobs = [];
        const tell = (s, one) => {
            const { to, jobs: more } = ask(s, one, now, Sealed.open);
            if (!known(to))
                throw Unknown.make({ text: state.write(to) });
            jobs.push(...more);
            return to;
        };
        const now_at = come_to(m, from, now, tell);
        const at = Option.isSome(e) ? tell(now_at, e.value) : now_at;
        return { at, jobs };
    };
    const hold = (from) => {
        let at = from;
        const hear = (e) => Effect.map(Clock.currentTimeMillis, (now) => {
            const to = run(at, e, now);
            at = to.at;
            return to.jobs;
        });
        return {
            get state() {
                return at;
            },
            /** When to call `wake`, in ms since 1970. */
            get due() {
                return due(at);
            },
            /** All whose time has come, in order, and then `e`. Gives the jobs to do. */
            hear: (e) => hear(Option.some(e)),
            /** All whose time has come, in order. Gives the jobs to do. Call it at `due`. */
            wake: hear(Option.none()),
        };
    };
    const opened = (one, text) => one.pipe(Effect.fromOption, Effect.mapError(() => Unknown.make({ text })));
    const open = (text) => opened(Option.filter(state.read(text), known), text);
    const saved = table === undefined
        ? Effect.die(Wrong.make({ message: 'it has no `saved`, so it was not proved for that' }))
        : kept(table);
    /** Reads, moves and saves, again from the start when somebody else was first. */
    const turn = Effect.fn('machine.turn')(function* (id, e) {
        yield* Effect.annotateCurrentSpan({ table });
        const { read, save } = yield* saved;
        for (let one = 0; one < TRIES; one++) {
            const row = yield* read(id);
            if (Option.isNone(row))
                return yield* Missing.make({ id });
            const from = yield* open(row.value.row);
            const now = yield* Clock.currentTimeMillis;
            const { at, jobs } = run(from, e, now);
            const text = state.write(at);
            if (text === row.value.row && jobs.length === 0)
                return at;
            const was = Option.some(row.value.revision);
            if (yield* save(id, was, text, due(at), Array.map(jobs, job.write)))
                return at;
        }
        return yield* Down.make({ cause: `${TRIES} others were first` });
    });
    /** What it is now, after everything whose time has come. */
    const look = (id) => turn(id, Option.none());
    /** Tells it something, after everything whose time has come. Gives what it is then. */
    const send = (id, e) => turn(id, Option.some(e));
    return {
        [PROVED]: true,
        /**
         * Every move there is and the jobs it owes, such as `Held Asked #1 on Paid #2 -> Sold Taken #2 + Thank #2`. Keep it
         * in the test, one on each line, so that a change to one is seen.
         */
        moves,
        hold: () => hold(m.start),
        text: (held) => state.write(held.state),
        /** One that was kept as text, when it is something this machine can be. */
        open: (text) => Effect.map(open(text), hold),
        /** A new one, saved. Says whether there was none by that id. */
        create: (id) => Effect.flatMap(saved, ({ save }) => save(id, Option.none(), state.write(m.start), due(m.start), [])),
        send,
        look,
        /**
         * Everything whose time has come: deadlines, and then the jobs, the oldest first. `work` does one, and gives the event
         * that comes of it, if any does. When it fails, nobody knows, and it is done again: so give its id to whoever does it.
         * What can not be opened stops nothing else, and is told at the end. From a cron or an alarm, and after a `send` whose
         * job should not wait for that.
         */
        tick: Effect.fn('machine.tick')(function* (work) {
            const { late, take, done } = yield* saved;
            const left = [];
            /** What fails is told at the end, and comes again. Only when nothing can be reached does it all stop. */
            const told = (id, what) => Effect.catch((why) => Schema.is(Down)(why)
                ? Effect.fail(why)
                : Effect.sync(() => void left.push({ id, what, why })));
            const come = yield* Clock.currentTimeMillis;
            for (;;) {
                const row = yield* late(come, come + MINUTE);
                if (Option.isNone(row))
                    break;
                const { id } = row.value;
                yield* look(id).pipe(told(id, 'its time has come'));
            }
            for (;;) {
                const now = yield* Clock.currentTimeMillis;
                const owed = yield* take(now, now + MINUTE);
                if (Option.isNone(owed))
                    break;
                const { n, id, job: text } = owed.value;
                yield* Effect.gen(function* () {
                    const what = yield* opened(job.read(text), text);
                    const e = yield* work(id, what);
                    if (e !== undefined)
                        yield* send(id, e);
                    yield* done(n);
                }).pipe(told(id, text));
            }
            if (left.length > 0)
                return yield* Undone.make({ left });
        }),
    };
};
