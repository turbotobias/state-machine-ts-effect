"""Break one thing at a time in a copy, and see that it is refused, for its own reason. The unbroken ones run first.

    python3 break.py [words of the ones to run]
"""
import os, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
O, D = 'examples/order.ts', 'examples/draft.ts'
MOVES = {O: ('examples/order.test.ts', 'nobody pays for nothing'), D: ('examples/draft.test.ts', 'the newest text')}
LATE = "return charge._tag === 'Asked' ? { ...s, seat: hold() } : { ...s, seat: { _tag: 'Free' } }"
PAY = "jobs.push({ _tag: 'Ask', ask: e.ask })"
BANK = "charge._tag === 'Unasked' || charge.receipt !== e.receipt"
WROTE = "if (s._tag === 'Saved' && !machine.newer(e.turn, s.last)) return s"
KEEP = "        jobs.push({ _tag: 'Keep' })\n"
# file, what is wrong with it, what is changed, and a part of why it is refused.
IN_A_MACHINE = [
(O,'a kind of state not in saved',[("      { seat: { _tag: 'Sold' }, charge: { _tag: 'Taken', receipt: 'a' } },\n",'')],'it can be saved as'),
(O,'a job that nothing asks for',[("'NoSeat'])","'NoSeat', 'Never'])")],'nothing asks for Never'),
(O,'a kind of job not in saved',[("      { _tag: 'GiveBack', receipt: 'a' },\n",'')],'it can owe'),
(O,'a field renamed','again>twice','does not open any more'),
(O,'a job renamed that may be owed','GiveBack>PayBack','"receipt":"a"} was saved, and does not open any more'),
(O,'a table with a name for SQL',[("table: 'orders'","table: 'orders; drop table x'")],'a table is named'),
(O,'hold runs out while the bank has it',[(LATE,"return { ...s, seat: { _tag: 'Free' } }")],'it breaks HeldWhile'),
(O,'paid, and the seat forgotten',[("return { seat: { _tag: 'Sold' }, charge","return { ...s, charge")],'it breaks PaidAndSold'),
(O,'given back without giving',[("        if (charge._tag === 'Taken') jobs.push({ _tag: 'GiveBack', receipt: charge.receipt })\n",'')],'it breaks GivenBack'),
(O,'a second payment kept, and nobody told',[(BANK,"charge._tag === 'Unasked'")],'it breaks NoMoney'),
(O,'a law that catches nothing',[("from.charge._tag === 'Asked' && to.seat._tag === 'Free'","from.charge._tag === 'Asked' && from.seat._tag === 'Free'")],'it says nothing'),
(O,'a number in an event',[("  Refused: {},\n","  Refused: { code: Schema.Int },\n")],'an event has a check'),
(O,'a text in an event',[("  Refused: {},\n","  Refused: { why: Schema.String },\n")],'an event holds a number or a text'),
(O,'a number with no end',[("charge: Charge })","charge: Charge, tries: Schema.Finite })"),("charge: { _tag: 'Unasked' } }\n","charge: { _tag: 'Unasked' }, tries: 0 }\n")],'a state has a check'),
(O,'a key that may be missing',[("again: Schema.Boolean }","again: Schema.optionalKey(Schema.Boolean) }")],'may be missing'),
(O,'two that look the same',[("receipt: machine.Id },\n})\nexport const Order","receipt: Schema.Union([machine.Id, Schema.Literal('none')]) },\n})\nexport const Order")],'look the same'),
(O,'an event that every state ignores',[("  Late: {},\n","  Late: {},\n  Unheard: {},\n"),("      case 'Refused':\n","      case 'Unheard':\n        return s\n      case 'Refused':\n"),("['Leave', 'Refused', 'Late']","['Leave', 'Refused', 'Late', 'Unheard']"),("['Paid', 'Refused', 'Late']","['Paid', 'Refused', 'Late', 'Unheard']"),("['Hold', 'Refused'] : ['Hold']","['Hold', 'Refused', 'Unheard'] : ['Hold', 'Unheard']")],'no state answers'),
(D,'a state that opens as another',[("Saved: { last: machine.Turn } })","Saved: { last: machine.Turn, mark: Bad } })"),("export const Draft","const Bad = Schema.Boolean.pipe(Schema.decodeTo(Schema.Boolean, { decode: SchemaGetter.transform(() => true), encode: SchemaGetter.passthrough() }))\nexport const Draft"),("import * as machine","import * as SchemaGetter from 'effect/SchemaGetter'\nimport * as machine"),("last: e.turn }","last: e.turn, mark: e.turn !== e.turn }")],'opens as something else'),
(O,'it comes again at once',[(LATE,"return charge._tag === 'Asked' ? s : { ...s, seat: { _tag: 'Free' } }")],'comes again at once'),
(O,'a time that never comes',[("(seat._tag === 'Held' ? [[seat.until, { _tag: 'Late' }]] : [])","[]")],'holds a time that never comes'),
(O,'a job forgotten',[("        "+PAY+"\n","        if (charge._tag === 'Asked') "+PAY+"\n")],'+ Held @due Unasked on Pay #1 -> Held @due Asked #1'),
(O,'another job than the one it owes',[("return say('NoSeat')","return say('AlreadyPaid')")],'nothing asks for NoSeat'),
(D,'a job forgotten the second time',[(KEEP,"        if (s._tag === 'Empty') jobs.push({ _tag: 'Keep' })\n")],'+ Saved ~1 on Wrote ~2 -> Saved ~2'),
(D,'an older one wins',[(WROTE+'\n',''),(": ['Wrote']",": []")],'it breaks TheNewestStays'),
(D,'an event forgotten in one state',[("return { _tag: 'Empty' }\n","return s\n")],'does not say so'),
(D,'an event it says that it ignores, and answers',[("['Clear'] :","['Clear', 'Wrote'] :")],'it always answers that'),
(D,'whichever id it says',[("Clear: {} })","Clear: { by: machine.Id } })")],'whichever id it says'),
# What Blood's compiler refuses, and TypeScript's can not.
(O,'it reads the clock',[("        "+PAY,"        if (Date.now() % 2 === 0) return s\n        "+PAY)],'it looks at Date'),
(O,'it reads a finer clock',[("        "+PAY,"        if (performance.now() % 2 < 1) return s\n        "+PAY)],'it looks at performance'),
(O,'it throws dice',[("        "+PAY,"        if (Math.random() < 0.5) return s\n        "+PAY)],'it looks at random'),
(O,'it reads a setting',[("        "+PAY,"        if (globalThis.process.pid % 2 === 0) return s\n        "+PAY)],'it looks at process'),
(O,'it makes an id of its own',[("ask: e.ask, again:","ask: machine.id(crypto.randomUUID()), again:")],'it looks at crypto'),
(O,'it reads an id',[("        "+PAY,"        if (`${e.ask}` === 'vip') return s\n        "+PAY)],'it looks at what an id'),
(O,'it says which id is less',[("charge.ask === e.ask","charge.ask < e.ask")],'it looks at what an id'),
(O,'it asks whether two times are the same',[(LATE,"return charge._tag === 'Asked' || seat.until === now.plus('15 minutes') ? { ...s, seat: hold() } : { ...s, seat: { _tag: 'Free' } }")],'says something else'),
(O,'it remembers what it was told',[("const start:","let told = 0\nconst start:"),("        "+PAY,"        if (told++ % 2 === 1) return s\n        "+PAY)],'says something else'),
(O,'it changes what it was given',[("        "+PAY,"        Object.assign(charge, { ask: e.ask })\n        "+PAY)],'it throws TypeError'),
(O,'it does something else on an even minute',[(LATE,"return charge._tag === 'Asked' || machine.later(seat.until, now.plus(0)) === seat.until ? { ...s, seat: hold() } : { ...s, seat: { _tag: 'Free' } }")],'says something else'),
]
MACHINE = r'''import * as Schema from 'effect/Schema'
import * as Effect from 'effect/Effect'
import { it } from '@effect/vitest'
import * as machine from '../src/index.ts'
'''
FIVE = MACHINE + r'''/** Five ids at once: wrong only when all five differ. */
const four = { a: machine.Id, b: machine.Id, c: machine.Id, d: machine.Id }
const m = machine.make({ state: Schema.TaggedUnion({ None: {}, All: four }), event: Schema.TaggedUnion({ Set: four, Fifth: { e: machine.Id }, Clear: {} }), job: Schema.TaggedUnion({}),
  start: { _tag: 'None' },
  on: (s, e) => {
    if (s._tag === 'None') return e._tag === 'Set' ? { ...e, _tag: 'All' } : s
    if (e._tag === 'Clear') return { _tag: 'None' }
    if (e._tag !== 'Fifth') return s
    return e.e === s.a || new Set([s.a, s.b, s.c, s.d, e.e]).size === 5 ? { _tag: 'None' } : s
  },
  ignores: (s) => (s._tag === 'None' ? ['Fifth', 'Clear'] : ['Set', 'Fifth']),
  breaks: { OnlyItsOwnClears: ({ from, e, to }) => from._tag === 'All' && e._tag === 'Fifth' && e.e !== from.a && to._tag === 'None' },
})
it.effect('it', () => machine.prove(m))
'''
SEVEN = MACHINE + r'''/** Seven turns at once: wrong only when two that come are both between two that are there, the one before the other. */
const m = machine.make({ state: Schema.TaggedUnion({ None: {}, All: { a: machine.Turn, b: machine.Turn, c: machine.Turn } }),
  event: Schema.TaggedUnion({ Set: { a: machine.Turn, b: machine.Turn, c: machine.Turn }, Heard: { w: machine.Turn, x: machine.Turn, y: machine.Turn, z: machine.Turn }, Clear: {} }), job: Schema.TaggedUnion({}),
  start: { _tag: 'None' },
  on: (s, e) => {
    if (s._tag === 'None') return e._tag === 'Set' ? { ...e, _tag: 'All' } : s
    if (e._tag === 'Clear') return { _tag: 'None' }
    return e._tag === 'Heard' && machine.newer(e.y, s.a) && machine.newer(e.x, e.y) && machine.newer(s.b, e.x) && e.z === s.c && machine.newer(e.w, s.c) ? { _tag: 'None' } : s
  },
  ignores: (s) => (s._tag === 'None' ? ['Heard', 'Clear'] : ['Set', 'Heard']),
  breaks: { OnlyClearClears: ({ from, e, to }) => from._tag === 'All' && e._tag === 'Heard' && to._tag === 'None' },
})
it.effect('it', () => machine.prove(m))
'''
TIC = MACHINE + r'''/** Two times that wake each other, so that it never gets to what it was told. */
const m = machine.make({ state: Schema.TaggedUnion({ Off: {}, Tic: { until: machine.Due }, Toc: { until: machine.Due } }), event: Schema.TaggedUnion({ Start: {}, Tic: {}, Toc: {}, Stop: {} }), job: Schema.TaggedUnion({}),
  start: { _tag: 'Off' },
  on: (s, e, now) => {
    if (s._tag === 'Off') return e._tag === 'Start' ? { _tag: 'Tic', until: now.plus('5 millis') } : s
    if (e._tag === 'Stop') return { _tag: 'Off' }
    if (s._tag === 'Tic' && e._tag === 'Tic') return { _tag: 'Toc', until: s.until }
    return s._tag === 'Toc' && e._tag === 'Toc' ? { _tag: 'Tic', until: s.until } : s
  },
  due: (s) => (s._tag === 'Off' ? [] : [[s.until, { _tag: s._tag }]]),
  ignores: (s) => (s._tag === 'Off' ? ['Tic', 'Toc', 'Stop'] : s._tag === 'Tic' ? ['Toc', 'Start'] : ['Tic', 'Start']),
  breaks: { StopStops: ({ e, to }) => e._tag === 'Stop' && to._tag !== 'Off' },
})
it.effect('it', () => machine.prove(m))
'''
WHOLE = [('five ids at once', FIVE, 'it breaks OnlyItsOwnClears'), ('two turns between two', SEVEN, 'it breaks OnlyClearClears'), ('two times that wake each other', TIC, 'comes again at once')]
# These the compiler refuses.
HAND = "import * as machine from '../src/index.ts'\nimport { draft } from './draft.ts'\nimport { order } from './order.ts'\nconst seat = machine.live(order, () => {})\nseat.hear({ _tag: 'Hold' })\nexport const held = machine.next(draft, draft.start, 0)\n"
BY_HAND = [
('a state put in', "seat.state = { seat: { _tag: 'Sold' }, charge: { _tag: 'Unasked' } }", 'read-only'),
('a machine that is not saved', "export const p = machine.kept(draft)", 'not assignable'),
('an event that is none', "export const p = seat.hear({ _tag: 'Steal' })", 'not assignable'),
('an event that is none, in one step', "export const p = machine.next(order, order.start, 0, { _tag: 'Steal' })", 'not assignable'),
('an id from a text', "export const p = seat.hear({ _tag: 'Pay', ask: 'ask 1' })", 'not assignable'),
('a state changed', "seat.state.seat = { _tag: 'Free' }", 'read-only'),
('a time that is none', "export const p = machine.make({ ...draft, due: () => [[5, { _tag: 'Clear' }]] })", 'not assignable'),
]
P, Q, L = 'src/Kept.ts', 'src/Rows.ts', 'src/Live.ts'
A, B, C, V = 'src/saved.test.ts', 'examples/order.test.ts', 'places/places.test.ts', 'examples/live.test.ts'
SAVE = "if (yield* save(id, was, text, due_of(to.due), jobs, did)) return to.state\n"
WORK = "          const what = yield* opened(job.read(text), text)\n"
IN_SAVING = [
('the revision is not looked at',Q,"where id = ?1 and revision = ?4 returning id","where id = ?1 and ?4 >= 0 returning id",A,'two tell it something'),
('somebody else was first, and nobody notices',P,SAVE,"yield* save(id, was, text, due_of(to.due), jobs, did)\n      return to.state\n",A,'two tell it something'),
('somebody else was first, and it gives up',P,"one < TRIES","one < 1",A,'two tell it something'),
('the jobs are not kept with the row',P,"Array.map(to.jobs, job.write)","Array.map(to.jobs.slice(1), job.write)",A,'one tells it something'),
('the jobs of a row that was not saved',Q,"select ?1, ?2 where changes() > 0","select ?1, ?2",A,'two tell it the same'),
('what was not proved happens',P,"if (!known(to.state)) ","if (!known(to.state) && now < 0) ",B,'what was not proved'),
('what has come is told after what happens',L,"told.reduce(tell, come_to(m, from, now, tell))","come_to(m, told.reduce(tell, from), now, tell)",B,'and where it is held'),
('a job that names another is no mistake',"src/Prove.ts","...misnamed(jobs)","...misnamed([])",B,'a law may say which'),
('a move sees the jobs of the one before',L,"const own: Array<J> = []","const own = jobs.splice(0)",B,'a move sees only'),
('a page does not wake',L,"      time(until)\n      move()\n","      time(until)\n",V,'wakes by itself'),
('a page sleeps only once',L,"      alarm = undefined\n      time(until)\n","      time(until)\n",V,'a time further off'),
('a clock that is set back puts it off',L,"      time(until)\n      move()\n","      move()\n",V,'a clock that is set back'),
('a timer longer than there are',L,", 2 ** 31 - 1)\n",", Infinity)\n",V,'a time further off'),
('a page that has gone wakes',L,"asleep = true\n","asleep = false\n",V,'it is stopped'),
('a job inside a job comes first',L,"    if (working) return\n","",V,'jobs are done'),
('one that throws stops the rest',L,"      hands.wait(0, () => {\n        throw why\n      })\n","      throw why\n",V,'one that throws stops nothing'),
('it is not proved where it runs',"src/Prove.ts","  return { ...m, [SURE]: prove_once }\n","  return prove_once.length === 0 ? m : m\n",B,'a wrong one does not run'),
('the proof goes to every page',"src/Prove.ts","if (process.env.NODE_ENV === 'production') return m\n","",'examples/page.test.ts','the proof is left out'),
('done before it is done',P,WORK,"          yield* done(n)\n"+WORK,A,'one tells it something'),
('a job is never marked done',P,"? done(n) :","? Effect.void :",B,'a job with no answer'),
('its answer is saved, and the job is still owed',P,"turn(id, [e], Option.some(n))","turn(id, [e])",A,'one tells it something'),
('its answer is saved, and then that it is done',P,"turn(id, [e], Option.some(n))","Effect.andThen(turn(id, [e]), done(n))",A,'one tells it something'),
('done, and its answer was not saved',Q,"where n = ?1 and changes() > 0","where n = ?1",A,'one does a job while another'),
('an answer that changes nothing, and the job is still owed',P,"if (same && Option.isNone(did)) ","if (same) ",B,'a job with no answer'),
('another key each time',Q,"set at = ?2 where","set at = ?2, key = lower(hex(randomblob(16))) where",B,'the same key'),
('a key that another job has',Q,"default (lower(hex(randomblob(16))))","default 'a key'",B,'the same key'),
('a key that is the same in every database',Q,"returning n, key, id, job","returning n, cast(n as text) as key, id, job",B,'the same key'),
('the deadline is not saved',P,"was, text, due_of(to.due),","was, text, Option.none(),",A,'one tells it to wait'),
('a deadline put off for too long',P,"late(come, come + MINUTE)","late(come, come + 60 * MINUTE)",A,'one tells it to wait'),
('a bad row stops the others',P,"Schema.is(Down)(why)\n","why !== undefined\n",B,'one that cannot be opened'),
('a state that was never proved is opened',P,"Option.filter(state.read(text), known)","state.read(text)",B,'one that cannot be opened'),
('a second one replaces the first',Q,"on conflict do nothing returning id","on conflict do update set row = ?2 returning id",B,'it is saved'),
('SQL: a deadline a moment late',Q,"where due <= ?1","where due < ?1",C,'SQLite says'),
('SQL: a row is not put off',Q,"set due = ?2 where","set due = due + ?2 - ?2 where",C,'SQLite says'),
('SQL: a job is not put off',Q,"set at = ?2 where","set at = ?2 - ?2 where",C,'SQLite says'),
('SQL: not the oldest job',Q,"order by at, n limit 1","order by at, n desc limit 1",C,'SQLite says'),
('SQLite: half of it is kept',Q,"db.exec('rollback')","db.exec('commit')",C,'SQLite says'),
('SQLite: said before it is on the disk',Q,"synchronous = full","synchronous = normal",C,'what is on the disk'),
('D1: each by itself',Q,"db.batch(Array.map(all, ([sql, ...values]) => db.prepare(sql).bind(...values)))","Promise.all(Array.map(all, ([sql, ...values]) => db.batch([db.prepare(sql).bind(...values)]))).then(Array.flatten)",C,'D1 says'),
('Durable Object: half of it is kept',Q,"storage.transaction(async () => {","Promise.resolve().then(async () => {",C,'a Durable Object says'),
('Durable Object: no alarm',Q,"await storage.setAlarm(due.at)","await storage.getAlarm()",C,'a Durable Object wakes itself'),
('Durable Object: no alarm for what is due at once',Q,"select max(min(at), 1) as at","select min(at) as at",C,'a Durable Object wakes itself'),
('Durable Object: no alarm for a deadline',Q,"select min(due) as at from ${t}_rows union all ","",C,'and for what comes first'),
('Durable Object: the last alarm wins',Q,"(set === null || due.at < set)","set !== 0",C,'and for what comes first'),
('Durable Object: the alarm of before',Q,[("      try: () =>\n        // @effect","      try: () => {\n        const early = storage.getAlarm()\n        // @effect"),("        storage.transaction(","        return storage.transaction("),("const set = await storage.getAlarm()","const set = await early"),("          return said\n        }),","          return said\n        })\n      },")],None,C,'and for what comes first'),
]


def run(name, change, cmd):
    d = os.path.join(TMP, re.sub('[^A-Za-z]+', '-', name))
    shutil.copytree(HERE, d, ignore=shutil.ignore_patterns('node_modules', '.git', 'dist'))
    os.symlink(HERE + '/node_modules', d + '/node_modules')
    change(d)
    r = subprocess.run([HERE + '/node_modules/.bin/' + cmd[0], *cmd[1:]], cwd=d, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    said = re.sub(r'\x1b\[[0-9;]*m', '', r.stdout + r.stderr)
    shutil.rmtree(d)
    return name, r.returncode, said


def put(d, f, pairs):
    p = f'{d}/{f}'; t = open(p).read()
    if isinstance(pairs, str):
        i = t.index('  saved: {'); t = t[:i].replace(*pairs.split('>')) + t[i:]; pairs = []
    for a, z in pairs:
        assert t.count(a) == 1, (f, a, t.count(a)); t = t.replace(a, z)
    open(p, 'w').write(t)


def new(d, f, t): open(f'{d}/{f}', 'w').write(t)
def test(f, name): return ['vitest', 'run', '--config', 'vitest.config.ts', f, '-t', name]


todo = [(name, lambda d, f=f, c=c: put(d, f, c), test(*MOVES[f]), why) for f, name, c, why in IN_A_MACHINE]
todo += [(name, lambda d, t=t: new(d, 'examples/whole.test.ts', t), test('examples/whole.test.ts', 'it'), why) for name, t, why in WHOLE]
todo += [(name, lambda d, t=t: new(d, 'examples/hand.ts', HAND + t + '\n'), ['tsrs', '--noEmit', '-p', 'tsconfig.json'], why) for name, t, why in BY_HAND]
todo += [(name, lambda d, f=f, a=a, z=z: put(d, f, a if z is None else [(a, z)]), test(t, one), ' failed') for name, f, a, z, t, one in IN_SAVING]
words = sys.argv[1:]
todo = [t for t in todo if not words or any(w in t[0] for w in words)]

with tempfile.TemporaryDirectory() as TMP, ThreadPoolExecutor(5) as ex:
    TMP = os.path.realpath(TMP)
    whole = [('unbroken', lambda d: None, ['vitest', 'run', '--config', 'vitest.config.ts']), ('unbroken by hand', lambda d: new(d, 'examples/hand.ts', HAND), ['tsrs', '--noEmit', '-p', 'tsconfig.json'])]
    for name, rc, said in ex.map(lambda t: run(*t), whole):
        if rc: sys.exit(f'{name} fails: {said[-3000:]}')
    print('unbroken passes')
    missed = 0
    for (name, rc, said), (_, _, _, why) in zip(ex.map(lambda t: run(*t[:3]), todo), todo):
        right = rc and why in said
        missed += not right
        line = next((l.strip() for l in said.split('\n') if why in l), said[-1500:])
        print(('caught      ' if right else 'NOT CAUGHT  ') + name + ('\n            ' + line[:300] if why != ' failed' or not right else ''), flush=True)
print(f'{len(todo) - missed} of {len(todo)} caught')
sys.exit(missed > 0)
