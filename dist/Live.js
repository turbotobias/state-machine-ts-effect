/** What the proof puts in the place of an id, a turn or a time. Whoever looks into one is told of. */
export class Sealed {
    #held;
    #looked;
    constructor(held, looked) {
        this.#held = held;
        this.#looked = looked;
    }
    [Symbol.toPrimitive]() {
        return this.#looked();
    }
    static open = (held) => (held instanceof Sealed ? held.#held : held);
}
const whole = (held) => Number.isSafeInteger(held);
export const is_id = (held) => held instanceof Sealed || typeof held === 'string';
export const is_turn = (held) => held instanceof Sealed || whole(held);
export const is_due = (held) => held instanceof Sealed || whole(held);
export const typed = (is, held) => {
    if (is(held))
        return held;
    throw new TypeError(`${String(held)} is not of the type that it has to be`);
};
/** Not for a machine. */
export const number_of = (held) => typed(whole, Sealed.open(held));
export const id = (text) => typed(is_id, text);
export const turn = (n) => typed(is_turn, n);
/** `ms` since 1970. */
export const at = (ms) => typed(is_due, ms);
/** Only at the edges: a machine that asks is refused. */
// oxlint-disable-next-line typescript/no-base-to-string -- An id is a text, or refuses to be read in the proof.
export const text = (held) => String(held);
/** Only at the edges. Of a time it is the ms since 1970. */
export const number = (held) => Number(held);
export const newer = (a, b) => number_of(a) > number_of(b);
export const later = (a, b) => (number_of(a) < number_of(b) ? b : a);
const UNITS = { milli: 1, second: 1_000, minute: 60_000, hour: 3_600_000, day: 86_400_000 };
export const ms_of = (time) => {
    if (typeof time === 'number')
        return time;
    const [many, unit] = time.split(' ');
    const found = Object.entries(UNITS).find(([name]) => name === unit || `${name}s` === unit);
    return Number(many) * (found?.[1] ?? Number.NaN);
};
/** Proves it, where that is still to be done. */
export const SURE = Symbol('sure');
/** What comes first of all that it waits for. */
export const first_due = (m, s) => {
    let first;
    for (const one of m.due?.(s) ?? [])
        if (first === undefined || number_of(one[0]) < number_of(first[0]))
            first = one;
    return first;
};
/** What it is when everything that has come by `now` was told, one after the other. */
export const come_to = (m, from, now, tell) => {
    let s = from;
    for (;;) {
        const first = first_due(m, s);
        if (first === undefined || number_of(first[0]) > now)
            return s;
        s = tell(s, first[1]);
    }
};
/**
 * One step, for whoever keeps it himself: all whose time has come by `now` (ms since 1970), in order, and then what it is
 * `told`. Gives the jobs to do, and when to call it again.
 */
export const next = (m, from, now, ...told) => {
    m[SURE]?.();
    const jobs = [];
    const plus = (time) => at(now + ms_of(time));
    const tell = (s, e) => {
        const own = [];
        const to = m.on(s, e, { plus }, own);
        jobs.push(...own);
        return to;
    };
    const state = told.reduce(tell, come_to(m, from, now, tell));
    const first = first_due(m, state);
    return { state, jobs: jobs, due: first && number_of(first[0]) };
};
const HANDS = {
    now: () => Date.now(),
    wait: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
    },
};
/**
 * One that runs in a page or a program. It wakes by itself when its time comes, and hands out its jobs one after the other:
 * `work` does one, or starts it. What comes of it is an event: `hear` it.
 */
export const live = (m, work, { from = m.start, hands = HANDS } = {}) => {
    let state = from;
    const owed = [];
    let working = false;
    let asleep = false;
    let alarm;
    const watch = new Set();
    /** One that throws stops nothing else, and whoever listens for errors hears it. */
    const alone = (run) => {
        try {
            run();
        }
        catch (why) {
            hands.wait(0, () => {
                throw why;
            });
        }
    };
    let latest = hands.now();
    /** It never goes back. Somebody sets the clock, and what comes in a minute would come an hour and a minute later. */
    const time = (at = hands.now()) => (latest = Math.max(latest, at));
    const set = (due) => {
        if (due === alarm?.due)
            return;
        alarm?.stop();
        alarm = undefined;
        if (due === undefined || asleep)
            return;
        const left = Math.max(0, due - time());
        // Longer than this a timer comes at once.
        const ms = Math.min(left, 2 ** 31 - 1);
        const until = latest + ms;
        const rings = () => {
            alarm = undefined;
            time(until);
            move();
        };
        alarm = { due, stop: hands.wait(ms, rings) };
    };
    const move = (...told) => {
        const to = next(m, state, time(), ...told);
        const moved = to.state !== state;
        state = to.state;
        set(to.due);
        owed.push(...to.jobs);
        if (moved)
            for (const see of Array.from(watch))
                alone(see);
        // One that is told something while it does a job does that one first.
        if (working)
            return;
        working = true;
        while (owed.length > 0) {
            for (const job of owed.splice(0, 1))
                alone(() => work(job));
        }
        working = false;
    };
    m[SURE]?.();
    const first = first_due(m, state);
    set(first && number_of(first[0]));
    return {
        get state() {
            return state;
        },
        hear: (e) => move(e),
        /** All whose time has come. It does that by itself, until it is stopped: then this starts it again. */
        wake: () => {
            asleep = false;
            move();
        },
        /** It wakes no more by itself. */
        stop: () => {
            asleep = true;
            set(undefined);
        },
        /** Runs `see` after each change, and gives what ends that: `useSyncExternalStore(it.subscribe, () => it.state)`. */
        subscribe: (see) => {
            watch.add(see);
            return () => void watch.delete(see);
        },
    };
};
