"""Machines made at random, judged in both languages: the verdict has to be the same, and where they are proved, every move.

    python3 alike.py [SEED] [HOW MANY]

It needs Blood, and github.com/turbotobias/state-machine-blood in a folder beside this repository.

A machine that is wrong in two ways may be refused for either: that is told, and is no fault.
"""
import collections, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SEED, MANY = (sys.argv[1:] + ['1', '60'][len(sys.argv) - 1:])[:2]
WHYS = ['does nothing on', 'always answers', 'it breaks', 'nothing leaves', 'nothing could break', 'nothing leads to', 'no state answers', 'whichever id', 'comes again', 'never comes', 'can be saved', 'can owe', 'open any more', 'opens as something', 'it throws', 'more ids']


def told(text): return {one.split(' ', 1)[0]: one.split(' ', 1)[1].strip() for one in text.split('@@')[1:]}
def why(one): return 'PROVED' if one.startswith('PROVED') else next((w for w in WHYS if w in one), one[:80])
def moves(one): return set(one[7:].split('\n'))


def sh(d, *cmd):
    r = subprocess.run(cmd, cwd=d, capture_output=True, text=True)
    if r.returncode: sys.exit(f'{" ".join(cmd)}\n{(r.stdout + r.stderr)[-3000:]}')
    return r.stderr


with tempfile.TemporaryDirectory() as d:
    shutil.copytree(HERE + '/../../state-machine-blood/machine', d + '/machine', ignore=shutil.ignore_patterns('*_tests.blood'))
    open(d + '/workspace.blood', 'w').write('Workspace { members: ["machine", "mut"] }\n')
    sh(HERE, 'node', 'make.mjs', SEED, MANY, d)
    sh(d, 'blood', 'pkg', 'lock')
    sh(d, 'blood', 'build', 'mut', '-o', 'said')
    ts, blood = told(open(d + '/said.txt').read()), told(sh(d, d + '/said'))
wrong = 0
for name in sorted(ts.keys() | blood.keys()):
    a, b = ts.get(name, 'not there'), blood.get(name, 'not there')
    same = moves(a) == moves(b) if a.startswith('PROVED') and b.startswith('PROVED') else a.startswith('REFUSED') and b.startswith('REFUSED')
    wrong += not same
    if not same or why(a) != why(b): print('two reasons' if same else 'NOT THE SAME', name, f'\n    TypeScript  {a[:400]}\n    Blood       {b[:400]}')
print(dict(collections.Counter(map(why, ts.values()))))
print(f'{len(ts) - wrong} of {len(ts)} are judged the same')
sys.exit(wrong > 0)
