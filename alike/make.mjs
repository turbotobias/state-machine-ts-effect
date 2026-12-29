/**
 * Small machines made at random, many of them wrong on purpose. Each is judged here by the proof in TypeScript, and
 * written out for those in Blood, Rust and Swift: `node make.mjs SEED HOW-MANY FOLDER`. `alike.py` runs them and compares.
 */
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import * as fs from 'node:fs'
import * as machine from '../src/index.ts'
const [, , from, count, out] = process.argv
let seed = 1
const rnd = () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const pick = (n) => Math.floor(rnd() * n)
const one = (xs) => xs[pick(xs.length)]
const chance = (p) => rnd() < p

const TS = {
  i: machine.Id,
  t: machine.Turn,
  d: machine.Due,
  b: Schema.Boolean,
  k: Schema.Literals(['A', 'B']),
}
const BL = { i: 'machine.Id', t: 'machine.Turn', d: 'machine.Due', b: 'bool', k: 'Kind' }
const fields = (kinds, max) => {
  const c = {}
  return Array.from({ length: pick(max + 1) }, () => {
    const t = one(kinds)
    c[t] = (c[t] ?? 0) + 1
    return { n: t + (c[t] - 1), t }
  }).filter((f) => !((f.t === 'd' || f.t === 'k' || f.t === 'b') && f.n[1] !== '0'))
}
const make = () => {
  const S = Array.from({ length: 2 + pick(3) }, (_, i) => ({
    n: 'S' + i,
    f: i === 0 ? [] : fields(['i', 'i', 't', 'd', 'b', 'k'], 2),
  }))
  // Now and then two times that wake each other, which chance alone hardly ever makes.
  const ring = S.length > 2 && chance(0.1)
  if (ring) for (const s of [S[1], S[2]]) s.f = [{ n: 'd0', t: 'd' }]
  const E = Array.from({ length: 2 + pick(3) }, (_, i) => ({
    n: 'E' + i,
    f: i === 0 ? [] : fields(['i', 'i', 't', 'k'], 2),
  }))
  const J = Array.from({ length: 1 + pick(2) }, (_, i) => ({
    n: 'J' + i,
    f: fields(['i', 'k', 'b'], 1),
  }))
  const refs = (s, e, t) => [
    ...s.f.filter((f) => f.t === t).map((f) => ({ v: 's', n: f.n })),
    ...e.f.filter((f) => f.t === t).map((f) => ({ v: 'e', n: f.n })),
  ]
  const value = (s, e, t) => {
    const r = refs(s, e, t)
    if (t === 'b' && (r.length === 0 || chance(0.6))) return { c: chance(0.5) }
    if (t === 'k' && (r.length === 0 || chance(0.4))) return { c: one(['A', 'B']) }
    if (t === 'd' && (r.length === 0 || chance(0.7))) return { plus: chance(0.15) ? 0 : 5 }
    return r.length === 0 ? undefined : one(r)
  }
  const build = (cs, s, e) => {
    const c = one(cs)
    const f = c.f.map((x) => value(s, e, x.t))
    return f.includes(undefined)
      ? undefined
      : { n: c.n, f: Object.fromEntries(c.f.map((x, i) => [x.n, f[i]])) }
  }
  const action = (s, e) => {
    const jobs = chance(0.35) ? [build(J, s, e)].filter(Boolean) : []
    return { to: chance(0.3) ? undefined : build(S, s, e), jobs }
  }
  const guard = (s, e) => {
    const all = []
    for (const [t, op] of [
      ['i', 'eq'],
      ['t', 'newer'],
    ]) {
      const r = refs(s, e, t)
      if (r.length > 1) {
        const a = one(r)
        const b = one(r.filter((x) => x !== a))
        all.push({ op, a, b }, { op, a, b })
      }
    }
    for (const t of ['b', 'k']) for (const a of refs(s, e, t)) all.push({ op: t, a })
    return all.length === 0 || chance(0.15) ? undefined : { ...one(all), not: chance(0.3) }
  }
  const rules = {}
  for (const s of S)
    for (const e of E)
      if (chance(0.62))
        rules[s.n + e.n] = {
          if: guard(s, e),
          yes: action(s, e),
          no: chance(0.6) ? { to: undefined, jobs: [] } : action(s, e),
        }
  const plain = E.filter((e) => e.f.every((f) => f.t === 'k'))
  const due = {}
  for (const s of S)
    for (const f of s.f) if (f.t === 'd' && !chance(0.05)) due[s.n] = { n: one(plain).n }
  if (ring && plain.length > 1)
    for (const [from, to, e] of [
      ['S1', 'S2', plain[0].n],
      ['S2', 'S1', plain[1].n],
    ]) {
      due[from] = { n: e }
      rules[from + e] = { yes: { to: { n: to, f: { d0: { v: 's', n: 'd0' } } }, jobs: [] } }
    }
  const conds = () => {
    const c = [{ k: 'to', n: one(S).n }]
    if (chance(0.7)) c.push({ k: 'from', n: one(S).n })
    if (chance(0.4)) c.push({ k: 'e', n: one(E).n })
    if (chance(0.3)) c.push({ k: chance(0.5) ? 'job' : 'nojob', n: one(J).n })
    return c
  }
  // What a state holds, beside what an event, the next state or a job holds.
  const pairs = () => {
    const of = (cs, k, t) =>
      cs.flatMap((c) => c.f.filter((f) => f.t === t).map((f) => ({ k, c, n: f.n })))
    const t = one(['i', 't'])
    const [mine, others] = [
      of(S, 'from', t),
      [...of(E, 'e', t), ...of(S, 'to', t), ...of(J, 'job', t), ...of(J, 'job', t)],
    ]
    if (mine.length === 0 || others.length === 0) return conds()
    const pair = { k: 'pair', a: one(mine), b: one(others), op: t, not: chance(0.5) }
    return chance(0.3) ? [pair, { k: 'e', n: one(E).n }] : [pair]
  }
  const laws = Array.from({ length: pick(3) }, (_, i) => ({
    n: 'L' + i,
    c: chance(0.5) ? pairs() : conds(),
  }))
  return { S, E, J, rules, due, laws, ring }
}

const start = { _tag: 'S0' }
const get = (r, s, e, now) =>
  'c' in r ? r.c : 'plus' in r ? now.plus(r.plus) : r.v === 's' ? s[r.n] : e[r.n]
const put = (b, s, e, now) => ({
  _tag: b.n,
  ...Object.fromEntries(Object.entries(b.f).map(([n, r]) => [n, get(r, s, e, now)])),
})
const on = (m) => (s, e, now, jobs) => {
  const r = m.rules[s._tag + e._tag]
  if (!r) return s
  const g = r.if
  const holds =
    g === undefined ||
    (g.op === 'eq'
      ? get(g.a, s, e, now) === get(g.b, s, e, now)
      : g.op === 'newer'
        ? machine.newer(get(g.a, s, e, now), get(g.b, s, e, now))
        : g.op === 'b'
          ? get(g.a, s, e, now)
          : get(g.a, s, e, now) === 'A') !== g.not
  const a = holds ? r.yes : r.no
  for (const j of a.jobs) jobs.push(put(j, s, e, now))
  return a.to === undefined ? s : put(a.to, s, e, now)
}
const VALUES = { i: ['a', 'b', 'c'], t: [1, 2, 3], d: [0], b: [false, true], k: ['A', 'B'] }
const every = (cs) =>
  cs.flatMap((c) =>
    c.f.reduce(
      (all, f) => all.flatMap((x) => VALUES[f.t].map((v) => ({ ...x, [f.n]: v }))),
      [{ _tag: c.n }],
    ),
  )
const canon = (x) => {
  const ids = []
  const ts = [
    ...new Set(
      Object.entries(x)
        .filter(([n]) => n[0] === 't')
        .map(([, v]) => v),
    ),
  ].sort((a, b) => a - b)
  return Object.fromEntries(
    Object.entries(x).map(([n, v]) => {
      if (n === '_tag') return [n, v]
      if (n[0] === 'i') {
        if (!ids.includes(v)) ids.push(v)
        return [n, VALUES.i[ids.indexOf(v)]]
      }
      return [n, n[0] === 't' ? ts.indexOf(v) + 1 : n[0] === 'd' ? 0 : v]
    }),
  )
}
const key = (s) =>
  s._tag +
  ['b0', 'k0']
    .filter((n) => n in s)
    .map((n) => ` ${n}=${s[n]}`)
    .join('')
const whole = (m) => {
  const events = every(m.E),
    run = on(m),
    now = { plus: () => 0 }
  const ignores = {},
    leaves = new Set()
  const seen = new Map([[JSON.stringify(start), start]]),
    owed = new Map()
  for (const [text, s] of seen) {
    const quiet = m.E.filter(
      (e) =>
        events
          .filter((x) => x._tag === e.n)
          .every((x) => {
            const jobs = []
            const to = canon(run(s, x, now, jobs))
            const raw = run(s, x, now, [])
            for (const j of jobs) {
              const c = canon(j)
              owed.set(JSON.stringify(c), c)
            }
            seen.set(JSON.stringify(to), seen.get(JSON.stringify(to)) ?? to)
            if (JSON.stringify(raw) !== text) leaves.add(s._tag)
            return true
          }) &&
        events
          .filter((x) => x._tag === e.n)
          .every((x) => {
            const jobs = []
            return JSON.stringify(run(s, x, now, jobs)) === text && jobs.length === 0
          }),
    ).map((e) => e.n)
    ignores[key(s)] ??= quiet
  }
  let ends = m.S.map((s) => s.n).filter((n) => !leaves.has(n))
  const spoil = chance(0.25) ? pick(4) : -1
  if (spoil === 0) {
    const k = one(Object.keys(ignores))
    ignores[k] = ignores[k].slice(1)
  }
  if (spoil === 1) {
    const k = one(Object.keys(ignores))
    const e = one(m.E).n
    if (!ignores[k].includes(e)) ignores[k] = [...ignores[k], e]
  }
  if (spoil === 2) ends = ends.slice(1)
  const states = [...seen.values()],
    jobs = [...owed.values()]
  let saved = chance(0.4) ? { table: 'kept', states, jobs } : undefined
  if (saved && spoil === 3)
    saved = chance(0.5)
      ? { ...saved, states: states.slice(0, -1) }
      : { ...saved, jobs: jobs.slice(0, -1) }
  if (saved && chance(0.08)) saved = { ...saved, states: [...saved.states, { _tag: 'Gone' }] }
  return { ...m, ignores, ends, saved }
}

const union = (cs) =>
  Schema.TaggedUnion(
    Object.fromEntries(cs.map((c) => [c.n, Object.fromEntries(c.f.map((f) => [f.n, TS[f.t]]))])),
  )
const pair_holds = ({ a, b, op, not }, m) =>
  m.from._tag === a.c.n &&
  (b.k === 'job' ? m.jobs : [m[b.k]]).some(
    (is) =>
      is._tag === b.c.n &&
      (op === 'i' ? is[b.n] === m.from[a.n] : machine.newer(is[b.n], m.from[a.n])) !== not,
  )
const holds = (c, m) =>
  c.k === 'pair'
    ? pair_holds(c, m)
    : c.k === 'to'
      ? m.to._tag === c.n
      : c.k === 'from'
        ? m.from._tag === c.n
        : c.k === 'e'
          ? m.e._tag === c.n
          : m.jobs.some((j) => j._tag === c.n) === (c.k === 'job')
const plain = (m, n) => ({
  _tag: n,
  ...Object.fromEntries(m.E.find((e) => e.n === n).f.map((f) => [f.n, 'A'])),
})
const ts = (m) =>
  machine.prove({
    state: union(m.S),
    event: union(m.E),
    job: union(m.J),
    start,
    on: on(m),
    ignores: (s) => m.ignores[key(s)] ?? [],
    breaks: Object.fromEntries(m.laws.map((l) => [l.n, (x) => l.c.every((c) => holds(c, x))])),
    due: (s) => (m.due[s._tag] ? [[s.d0, plain(m, m.due[s._tag].n)]] : []),
    ends: (s) => m.ends.includes(s._tag),
    ...(m.saved ? { saved: m.saved } : {}),
  })
const blood = (m, name) => {
  const en = (n, cs, d) =>
    `@derive(${d})\n@std.Json(tag: "_tag", deny_unknown_fields)\npub enum ${n} { ${cs.map((c) => c.n + (c.f.length ? ` { ${c.f.map((f) => `${f.n}: ${BL[f.t]}`).join(', ')} }` : '')).join(', ')} }`
  const ref = (r) =>
    'c' in r
      ? typeof r.c === 'boolean'
        ? String(r.c)
        : '.' + r.c
      : 'plus' in r
        ? `now.plus(${r.plus})`
        : `${r.v}_${r.n}`
  const val = (b) =>
    '.' +
    b.n +
    (Object.keys(b.f).length
      ? ` { ${Object.entries(b.f)
          .map(([n, r]) => `${n}: ${ref(r)}`)
          .join(', ')} }`
      : '')
  const act = (a) =>
    `{ ${a.jobs.map((j) => `jobs.push(${val(j)}); `).join('')}${a.to ? val(a.to) : 's'} }`
  const pat = (c, v, used) => {
    const u = c.f.filter((f) => used.includes(`${v}_${f.n}`))
    return (
      '.' +
      c.n +
      (c.f.length
        ? ` { ${[...u.map((f) => `${f.n}: ${v}_${f.n}`), ...(u.length < c.f.length ? ['..'] : [])].join(', ')} }`
        : '')
    )
  }
  const arms = []
  for (const s of m.S)
    for (const e of m.E) {
      const r = m.rules[s.n + e.n]
      if (!r) continue
      const g = r.if
      const cond =
        g &&
        (g.not ? '!' : '') +
          '(' +
          (g.op === 'eq'
            ? `${ref(g.a)} == ${ref(g.b)}`
            : g.op === 'newer'
              ? `${ref(g.a)}.newer(${ref(g.b)})`
              : g.op === 'b'
                ? ref(g.a)
                : `${ref(g.a)} is .A`) +
          ')'
      const body = g ? `if ${cond} ${act(r.yes)} else ${act(r.no)}` : act(r.yes)
      arms.push(`            (${pat(s, 's', body)}, ${pat(e, 'e', body)}) => ${body},`)
    }
  const any = { i: 'machine.any', t: 'machine.Turn.new(0)', k: '.A' }
  const ev = (n) => {
    const e = m.E.find((x) => x.n === n)
    return '.' + n + (e.f.length ? ` { ${e.f.map((f) => `${f.n}: ${any[f.t]}`).join(', ')} }` : '')
  }
  const ign = Object.entries(m.ignores).map(([k, es]) => {
    const [tag, ...rest] = k.split(' ')
    const f = m.S.find((s) => s.n === tag).f
    return `            .${tag}${f.length ? ` { ${[...rest.map((r) => r.split('=')[0]), ...(rest.length < f.length ? ['..'] : [])].join(', ')} }` : ''}${
      rest.length
        ? ` if ${rest
            .map((r) => {
              const [n, v] = r.split('=')
              return n === 'b0' ? (v === 'true' ? 'b0' : '!b0') : `k0 is .${v}`
            })
            .join(' && ')}`
        : ''
    } => [${es.map(ev).join(', ')}],`
  })
  const cond = (c) => {
    if (c.k === 'pair') {
      const is = ({ c: of, n }, as) => `.${of.n} { ${n}: ${as}${of.f.length > 1 ? ', ..' : ''} }`
      const both = `from is ${is(c.a, 'mine')} && ${c.b.k === 'job' ? 'j' : c.b.k} is ${is(c.b, 'other')} && ${c.not ? '!' : ''}(${c.op === 'i' ? 'other == mine' : 'other.newer(mine)'})`
      return c.b.k === 'job' ? `jobs.any({ j => ${both} })` : `(${both})`
    }
    const p = (cs) => '.' + c.n + (cs.find((x) => x.n === c.n).f.length ? ' { .. }' : '')
    return c.k === 'to'
      ? `(to is ${p(m.S)})`
      : c.k === 'from'
        ? `(from is ${p(m.S)})`
        : c.k === 'e'
          ? `(e is ${p(m.E)})`
          : `${c.k === 'job' ? '' : '!'}jobs.any({ j => j is ${p(m.J)} })`
  }
  const dues = Object.entries(m.due).map(
    ([s, e]) =>
      `.${s} { d0${m.S.find((x) => x.n === s).f.length > 1 ? ', ..' : ''} } => [(d0, ${ev(e.n)})], `,
  )
  const laws = m.laws.length
    ? m.laws
    : [
        {
          n: 'L9',
          c: [
            { k: 'to', n: 'S1' },
            { k: 'from', n: 'S1' },
            { k: 'e', n: 'E0' },
            { k: 'e', n: 'E1' },
          ],
        },
      ]
  return `namespace ${name}
@derive(Copy, Eq, std.Show, std.Draw, std.Json)
pub enum Kind { A, B }
${en('State', m.S, 'Copy, std.Show, std.Draw, std.Json')}
${en('Event', m.E, 'Copy, std.Show, std.Draw, std.Json')}
${en('Job', m.J, 'Copy, std.Show, std.Draw, std.Json')}
@derive(Copy, std.Show, std.Draw)
pub enum Law { ${m.laws.map((l) => l.n).join(', ')} }
impl machine.Machine<Event, Job, Law> for State {
    fn start() -> Self { .S0 }
    fn on(s: Self, e: Event, now: machine.Now, mut jobs: Vec<Job>) -> Self {
        match (s, e) {
${arms.join('\n')}${arms.length === m.S.length * m.E.length ? '' : '\n            _ => s,'}
        }
    }
    fn due(s: Self) -> Vec<(machine.Due, Event)> { match s { ${dues.join('')}${m.S.every((c) => c.n in m.due) ? '' : '_ => [] '}} }
    fn ignores(s: Self) -> Vec<Event> {
        match s {
${ign.join('\n')}${m.S.every((c) => c.n in m.ignores) ? '' : '\n            _ => [],'}
        }
    }
    fn breaks(law: Law, from: Self, e: Event, to: Self, jobs: Vec<Job>) -> bool { match law { ${laws.map((l) => `.${l.n} => ${l.c.map(cond).join(' && ')}`).join(', ')} } }
    fn ends(s: Self) -> bool { ${m.ends.length ? `s is ${m.ends.map((n) => '.' + n + (m.S.find((s) => s.n === n).f.length ? ' { .. }' : '')).join(' | ')}` : 'false'} }
${m.saved ? `    fn saved() -> Option<machine.Saved> { .Some(machine.Saved { table: "kept", states: [${m.saved.states.map((s) => `r#"${JSON.stringify(s)}"#`).join(', ')}], jobs: [${m.saved.jobs.map((s) => `r#"${JSON.stringify(s)}"#`).join(', ')}] }) }\n` : ''}}
`
}
const swift = (m, name) => {
  const of = { i: 'Id', t: 'Turn', d: 'Due', b: 'Bool', k: 'Kind' }
  const any = { i: '.any', t: '.any', k: '.A' }
  const list = (cs) =>
    cs
      .map((c) => c.n + (c.f.length ? `(${c.f.map((f) => `${f.n}: ${of[f.t]}`).join(', ')})` : ''))
      .join(', ')
  const ref = (r) =>
    'c' in r
      ? typeof r.c === 'boolean'
        ? String(r.c)
        : 'Kind.' + r.c
      : 'plus' in r
        ? `now + .milliseconds(${r.plus})`
        : `${r.v}_${r.n}`
  const val = (b) =>
    `.${b.n}${
      Object.keys(b.f).length
        ? `(${Object.entries(b.f)
            .map(([n, r]) => `${n}: ${ref(r)}`)
            .join(', ')})`
        : ''
    }`
  const act = (a) =>
    `{ ${a.jobs.map((j) => `jobs.append(${val(j)}); `).join('')}return ${a.to ? val(a.to) : 's'} }`
  const pat = (c, v, used) =>
    `.${c.n}${c.f.length ? `(${c.f.map((f) => (used.includes(`${v}_${f.n}`) ? `let ${v}_${f.n}` : '_')).join(', ')})` : ''}`
  const arms = m.S.flatMap((s) =>
    m.E.flatMap((e) => {
      const r = m.rules[s.n + e.n]
      if (!r) return []
      const g = r.if
      const test =
        g &&
        `${g.not ? '!' : ''}(${
          g.op === 'eq'
            ? `${ref(g.a)} == ${ref(g.b)}`
            : g.op === 'newer'
              ? `${ref(g.a)} > ${ref(g.b)}`
              : g.op === 'b'
                ? ref(g.a)
                : `${ref(g.a)} == .A`
        })`
      const body = g ? `if ${test} ${act(r.yes)} else ${act(r.no)}` : act(r.yes).slice(2, -2)
      return [`    case (${pat(s, 's', body)}, ${pat(e, 'e', body)}): ${body}`]
    }),
  )
  const ev = (n) => {
    const e = m.E.find((x) => x.n === n)
    return `.${n}${e.f.length ? `(${e.f.map((f) => `${f.n}: ${any[f.t]}`).join(', ')})` : ''}`
  }
  const ign = Object.entries(m.ignores).map(([k, es]) => {
    const [tag, ...rest] = k.split(' ')
    const want = Object.fromEntries(rest.map((r) => r.split('=')))
    const f = m.S.find((s) => s.n === tag).f
    const held = f.map(({ n }) => (n in want ? (n === 'b0' ? want[n] : `.${want[n]}`) : '_'))
    return `    case .${tag}${f.length ? `(${held.join(', ')})` : ''}: [${es.map(ev).join(', ')}]`
  })
  const pair = ({ a, b, op, not }) => {
    const is = ({ c, n }, as) =>
      `case .${c.n}(${c.f.map((f) => (f.n === n ? `let ${as}` : '_')).join(', ')})`
    const both = `guard ${is(a, 'mine')} = move.from, ${is(b, 'other')} = ${b.k === 'job' ? 'job' : `move.${b.k}`} else { return false }; return ${not ? '!' : ''}(other ${op === 'i' ? '==' : '>'} mine)`
    return b.k === 'job'
      ? `move.jobs.contains { job -> Bool in ${both} }`
      : `({ () -> Bool in ${both} }())`
  }
  const test = (c) =>
    c.k === 'pair'
      ? pair(c)
      : c.k === 'to' || c.k === 'from' || c.k === 'e'
        ? `move.${c.k}.is("${c.n}")`
        : `${c.k === 'job' ? '' : '!'}move.jobs.contains { $0.is("${c.n}") }`
  const dues = Object.entries(m.due).map(([s, e]) => {
    const f = m.S.find((x) => x.n === s).f
    return `    case .${s}(${f.map((x) => (x.n === 'd0' ? 'let d0' : '_')).join(', ')}): [(d0, ${ev(e.n)})]`
  })
  const texts = (all) => `[${all.map((one) => `#"${JSON.stringify(one)}"#`).join(', ')}]`
  return `import StateMachine
enum ${name}: ${m.saved ? 'Saved' : ''}Machine {
  static let proved = prove()
  enum Kind: String, Finite { case A, B }
  enum State: Finite { case ${list(m.S)} }
  enum Event: Finite { case ${list(m.E)} }
  enum Job: Finite { case ${list(m.J)} }
  enum Law: Finite { case ${m.laws.map((l) => l.n).join(', ')} }
  static let start = State.S0
  static func on(_ s: State, _ e: Event, _ now: Now, _ jobs: inout [Job]) -> State {
    switch (s, e) {
${arms.join('\n')}
    default: return s
    }
  }
  static func due(_ s: State) -> [(Due, Event)] {
    switch s {
${dues.join('\n')}
    default: []
    }
  }
  static func ignores(_ s: State) -> [Event] {
    switch s {
${ign.join('\n')}
    default: []
    }
  }
  static func ends(_ s: State) -> Bool { [${m.ends.map((n) => `"${n}"`).join(', ')}].contains { s.is($0) } }
  static func breaks(_ law: Law, _ move: Move<Self>) -> Bool {
    switch law {
${m.laws.map((l) => `    case .${l.n}: ${l.c.map(test).join(' && ')}`).join('\n')}
    }
  }
${m.saved ? `  static let saved = Saved(table: "kept", states: ${texts(m.saved.states)}, jobs: ${texts(m.saved.jobs)})\n` : ''}}
`
}
const rust = (m) => {
  const of = { i: 'Id', t: 'Turn', d: 'Due', b: 'bool', k: 'Kind' }
  const list = (cs) =>
    cs
      .map(
        (c) => c.n + (c.f.length ? ` { ${c.f.map((f) => `${f.n}: ${of[f.t]}`).join(', ')} }` : ''),
      )
      .join(', ')
  const ref = (r) =>
    'c' in r
      ? typeof r.c === 'boolean'
        ? String(r.c)
        : 'Kind::' + r.c
      : 'plus' in r
        ? `now + Duration::from_millis(${r.plus})`
        : `${r.v}_${r.n}.clone()`
  const val = (of, b) =>
    `${of}::${b.n} { ${Object.entries(b.f)
      .map(([n, r]) => `${n}: ${ref(r)}`)
      .join(', ')} }`
  const act = (a) =>
    `{ ${a.jobs.map((j) => `jobs.push(${val('Job', j)}); `).join('')}return ${a.to ? val('State', a.to) : 'self'} }`
  const pat = (of, c, v) => `${of}::${c.n} { ${c.f.map((f) => `${f.n}: ${v}_${f.n}`).join(', ')} }`
  const arms = m.S.flatMap((s) =>
    m.E.flatMap((e) => {
      const r = m.rules[s.n + e.n]
      if (!r) return []
      const g = r.if
      const held = (r) => `${r.v}_${r.n}`
      const test =
        g &&
        `${g.not ? '!' : ''}(${
          g.op === 'eq'
            ? `${held(g.a)} == ${held(g.b)}`
            : g.op === 'newer'
              ? `${held(g.a)} > ${held(g.b)}`
              : g.op === 'b'
                ? `*${held(g.a)}`
                : `*${held(g.a)} == Kind::A`
        })`
      const body = g ? `{ if ${test} ${act(r.yes)} else ${act(r.no)} }` : act(r.yes)
      return [`            (${pat('State', s, 's')}, ${pat('Event', e, 'e')}) => ${body}`]
    }),
  )
  const any = { i: 'Id::new("any")', t: 'Turn::default()', k: 'Kind::A' }
  const ev = (n) =>
    `Event::${n} { ${m.E.find((x) => x.n === n)
      .f.map((f) => `${f.n}: ${any[f.t]}`)
      .join(', ')} }`
  const some = (of, names) =>
    names.length
      ? `matches!(${of === 'Event' ? 'e' : 'self'}, ${names.map((n) => `${of}::${n} { .. }`).join(' | ')})`
      : 'false'
  const ign = Object.entries(m.ignores).map(([k, es]) => {
    const [tag, ...rest] = k.split(' ')
    const held = rest
      .map((r) => r.split('='))
      .map(([n, v]) => `${n}: ${n === 'b0' ? v : `Kind::${v}`}, `)
    return `            State::${tag} { ${held.join('')}.. } => ${some('Event', es)},`
  })
  const pair = ({ a, b, op, not }) => {
    const is = (type, { c, n }, as) => `${type}::${c.n} { ${n}: ${as}, .. }`
    const both = (it) =>
      `matches!((m.from, ${it}), (${is('State', a, 'mine')}, ${is(b.k === 'job' ? 'Job' : b.k === 'e' ? 'Event' : 'State', b, 'other')}) if ${not ? '!' : ''}(other ${op === 'i' ? '==' : '>'} mine))`
    return b.k === 'job' ? `m.jobs.iter().any(|j| ${both('j')})` : both(`m.${b.k}`)
  }
  const test = (c) =>
    c.k === 'pair'
      ? pair(c)
      : c.k === 'to' || c.k === 'from'
        ? `matches!(m.${c.k}, State::${c.n} { .. })`
        : c.k === 'e'
          ? `matches!(m.e, Event::${c.n} { .. })`
          : `${c.k === 'job' ? '' : '!'}m.jobs.iter().any(|j| matches!(j, Job::${c.n} { .. }))`
  const dues = Object.entries(m.due).map(
    ([s, e]) => `            State::${s} { d0, .. } => vec![(*d0, ${ev(e.n)})],`,
  )
  const texts = (all) => `&[${all.map((one) => `r#"${JSON.stringify(one)}"#`).join(', ')}]`
  const kind = '#[derive(Clone, Debug, PartialEq, Finite)]\npub enum'
  return `use state_machine::*;
${kind} Kind { A, B }
${kind} State { ${list(m.S)} }
${kind} Event { ${list(m.E)} }
${kind} Job { ${list(m.J)} }
#[machine]
impl Machine for State {
    type Event = Event;
    type Job = Job;
    const START: State = State::S0;
    fn on(self, e: Event, now: Now, jobs: &mut Vec<Job>) -> State {
        match (&self, &e) {
${arms.join('\n')}
            _ => self,
        }
    }
    fn due(&self) -> Vec<(Due, Event)> {
        match self {
${dues.join('\n')}
            _ => vec![],
        }
    }
    fn ignores(&self, e: &Event) -> bool {
        match self {
${ign.join('\n')}
            _ => false,
        }
    }
    fn ends(&self) -> bool { ${some('State', m.ends)} }
    const LAWS: &'static [Law<State>] = &[${m.laws.map((l) => `("${l.n}", |m| ${l.c.map(test).join(' && ')})`).join(', ')}];
${m.saved ? `    const SAVED: Option<Saved> = Some(Saved { table: "kept", states: ${texts(m.saved.states)}, jobs: ${texts(m.saved.jobs)} });\n` : ''}}
`
}
const said = []
fs.mkdirSync(`${out}/mut`, { recursive: true })
fs.mkdirSync(`${out}/swift`, { recursive: true })
fs.mkdirSync(`${out}/rust`, { recursive: true })
const names = []
let tries = 0
let refused = 0
const kept = {}
const WHY =
  /.*?(PROVED|does nothing on|always answers|it breaks|nothing leaves|nothing could break|nothing leads to|nothing asks for|no state answers|whichever id|comes again|never comes|can be saved|can owe|open any more|it throws).*/s
for (let i = 0; names.length < Number(count); i++) {
  seed = Number(from) * 100_003 + i * 7919 + 17
  for (let k = 0; k < 5; k++) rnd()
  const m = whole(make())
  if (m.laws.length === 0) {
    m.laws.push({
      n: 'L0',
      c: [
        { k: 'to', n: 'S1' },
        { k: 'from', n: 'S0' },
        { k: 'nojob', n: 'J0' },
        { k: 'e', n: 'E1' },
      ],
    })
  }
  const verdict = Effect.runSync(
    Effect.match(ts(m), {
      onSuccess: (moves) => `PROVED ${moves}`,
      onFailure: (w) => `REFUSED ${w.message}`,
    }),
  )
  tries++
  // Not too many of the same reason.
  const reason = verdict.replace(WHY, '$1') + (m.ring ? ' in turn' : '')
  const proved = verdict.startsWith('PROVED')
  if (proved ? names.length - refused > Number(count) / 2 : refused > Number(count) / 2) continue
  if (!proved && (kept[reason] ?? 0) > Number(count) / 40) continue
  if (!proved) refused++
  kept[reason] = (kept[reason] ?? 0) + 1
  const name = `r${names.length}`
  names.push(name)
  said.push(`${name} ${verdict}`)
  fs.writeFileSync(`${out}/mut/${name}.blood`, blood(m, name))
  fs.writeFileSync(`${out}/swift/${name}.swift`, swift(m, name))
  fs.writeFileSync(`${out}/rust/${name}.rs`, rust(m))
}
fs.writeFileSync(`${out}/said.txt`, said.map((s) => `@@${s}\n`).join(''))
fs.writeFileSync(
  `${out}/mut/package.blood`,
  'Package { name: "altered", entry: "altered.main", deps: [Dep { name: "machine", caps: [.Clock] }] }\n',
)
fs.writeFileSync(
  `${out}/mut/main.blood`,
  `namespace altered
fn say<S: machine.Machine<E, J, L> + std.Clone + std.Show + std.Draw + std.Json, E: std.Clone + std.Show + std.Draw, J: std.Clone + std.Show + std.Draw + std.Json, L: std.Show + std.Draw>(name: str) needs { std.sys.Stdio } {
    let said = try { "PROVED \${machine.prove<S, E, J, L>()?.moves()}" } catch { why => "REFUSED \${why}" }
    std.sys.Stdio.eprintln("@@$name \${said}")
}
fn main() { provide { std.sys.Host } {
${names.map((n) => `        say<${n}.State, ${n}.Event, ${n}.Job, ${n}.Law>("${n}")`).join('\n')}
    } }
`,
)
fs.writeFileSync(
  `${out}/swift/main.swift`,
  `import Foundation
@testable import StateMachine
extension Finite { func \`is\`(_ name: String) -> Bool { StateMachine.name(of: self) == name } }
func say<M: Machine>(_ name: String, _: M.Type) {
  do { print("@@\\(name) PROVED \\(try M.check(file: ""))") } catch { print("@@\\(name) REFUSED \\(error)") }
}
${names.map((n) => `say("${n}", ${n}.self)`).join('\n')}
`,
)
fs.writeFileSync(
  `${out}/rust/main.rs`,
  `#![allow(warnings)]
${names.map((n) => `mod ${n};`).join('\n')}
fn say<M: state_machine::Machine>(name: &str) {
    match state_machine::run::check::<M>() {
        Ok(moves) => println!("@@{name} PROVED {moves}"),
        Err(why) => println!("@@{name} REFUSED {why}"),
    }
}
fn main() {
    std::panic::set_hook(Box::new(|_| {}));
${names.map((n) => `    say::<${n}::State>("${n}");`).join('\n')}
}
`,
)
console.log(tries, 'tried', kept)
