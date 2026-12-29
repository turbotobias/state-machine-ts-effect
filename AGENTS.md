# Changing this repository

```bash
pnpm install
pnpm check                      # types, Effect's own diagnostics, lint, format, and that dist/ is today's build
pnpm test
pnpm dist                       # after any change in src/: dist/ is committed, so that a tag installs with nothing to build
python3 break.py                # plants a fault at a time, and each has to be refused for its own reason
python3 alike/alike.py 1 60     # random machines, judged here and in Blood (state-machine-blood in the folder beside this one)
```

- `src/Machine.ts` is what a machine is, `Shape.ts` reads its types, `Prove.ts` tries every case, `Rows.ts` is all the SQL, and
  `Proved.ts` runs it.
- **A check is never lost.** What refuses less than before needs the reason in the commit, and a new check comes with a fault
  in `break.py`.
- The words of a move, the tables and the JSON are the same as in
  [state-machine-blood](https://github.com/turbotobias/state-machine-blood). Change them in both, or in neither.
- It is public: no product's name, path, data or rule in code, tests, commits or issues.
- A release: raise `version` in `package.json` and the tag in `README.md`, `pnpm dist`, all of the above, commit, tag `vX.Y.Z`,
  push both.
