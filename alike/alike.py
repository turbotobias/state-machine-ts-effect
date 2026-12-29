"""Machines made at random, judged in each language: the verdict has to be the same, and where they are proved, every move.

    python3 alike.py [SEED] [HOW MANY]

It needs Blood, Rust and Swift, and state-machine-blood, state-machine-rust and state-machine-swift in folders beside
this repository.

A machine that is wrong in two ways may be refused for either: that is told, and is no fault.
"""
import collections, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
SEED, MANY = (sys.argv[1:] + ['1', '60'][len(sys.argv) - 1:])[:2]
WHYS = ['does nothing on', 'always answers', 'it breaks', 'nothing leaves', 'nothing could break', 'nothing leads to', 'nothing asks for', 'no state answers', 'whichever id', 'comes again', 'never comes', 'can be saved', 'can owe', 'open any more', 'opens as something', 'it throws', 'more ids']


def told(text): return {one.split(' ', 1)[0]: one.split(' ', 1)[1].strip() for one in text.split('@@')[1:]}
def why(one): return 'PROVED' if one.startswith('PROVED') else next((w for w in WHYS if w in one), one[:80])
def moves(one): return set(one[7:].split('\n'))


def sh(d, *cmd):
    r = subprocess.run(cmd, cwd=d, capture_output=True, text=True)
    if r.returncode: sys.exit(f'{" ".join(cmd)}\n' + '\n'.join(l for l in (r.stdout + r.stderr).split('\n') if 'error' in l)[-3000:])
    return r


def in_blood(d):
    shutil.copytree(HERE + '/../../state-machine-blood/machine', d + '/machine', ignore=shutil.ignore_patterns('*_tests.blood'))
    open(d + '/workspace.blood', 'w').write('Workspace { members: ["machine", "mut"] }\n')
    sh(d, 'blood', 'pkg', 'lock')
    sh(d, 'blood', 'build', 'mut', '-o', 'said')
    return told(sh(d, d + '/said').stderr)


def in_swift(d):
    shutil.copytree(HERE + '/../../state-machine-swift/Sources/StateMachine', d + '/Sources/StateMachine')
    open(d + '/Package.swift', 'w').write('''// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "alike", platforms: [.macOS(.v14)], targets: [
  .target(name: "StateMachine"), .executableTarget(name: "said", dependencies: ["StateMachine"], path: "swift"),
])
''')
    return told(sh(d, 'swift', 'run', 'said').stdout)


def in_rust(d):
    open(d + '/Cargo.toml', 'w').write(f'''[package]
name = "said"
version = "0.0.0"
edition = "2024"
[[bin]]
name = "said"
path = "rust/main.rs"
[dependencies]
state-machine = {{ path = "{HERE}/../../state-machine-rust" }}
[profile.dev]
debug = 0
''')
    return told(sh(d, 'cargo', 'run', '-q').stdout)


with tempfile.TemporaryDirectory() as d, ThreadPoolExecutor(3) as ex:
    d = os.path.realpath(d)
    sh(HERE, 'node', 'make.mjs', SEED, MANY, d)
    ts = told(open(d + '/said.txt').read())
    others = {'Blood': ex.submit(in_blood, d), 'Rust': ex.submit(in_rust, d), 'Swift': ex.submit(in_swift, d)}
    others = {language: one.result() for language, one in others.items()}
wrong = 0
for language, them in others.items():
    for name in sorted(ts.keys() | them.keys()):
        a, b = ts.get(name, 'not there'), them.get(name, 'not there')
        same = moves(a) == moves(b) if a.startswith('PROVED') and b.startswith('PROVED') else a.startswith('REFUSED') and b.startswith('REFUSED')
        wrong += not same
        if not same or why(a) != why(b): print('two reasons' if same else 'NOT THE SAME', name, f'\n    TypeScript  {a[:400]}\n    {language:10}  {b[:400]}')
print(dict(collections.Counter(map(why, ts.values()))))
print(f'{3 * len(ts) - wrong} of {3 * len(ts)} are judged the same')
sys.exit(wrong > 0)
