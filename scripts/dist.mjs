// The JavaScript and types in dist/, committed so that a git tag installs with nothing to build.
// node scripts/dist.mjs [--check]
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = join(import.meta.dirname, '..')
const DIST = join(HOME, 'dist')
const out = mkdtempSync(join(tmpdir(), 'typescript-machine-'))
const tsrs = join(HOME, 'node_modules/.bin/tsrs')
execFileSync(tsrs, ['-p', 'tsconfig.build.json', '--outDir', out], { cwd: HOME, stdio: 'inherit' })
for (const name of readdirSync(out)) {
  const text = readFileSync(join(out, name), 'utf8')
  writeFileSync(join(out, name), text.replaceAll(/(from '\.\/[^']+)\.ts'/g, "$1.js'"))
}
const all = (folder) =>
  JSON.stringify(
    readdirSync(folder)
      .sort()
      .map((name) => [name, readFileSync(join(folder, name), 'utf8')]),
  )
if (!process.argv.includes('--check')) {
  rmSync(DIST, { recursive: true, force: true })
  cpSync(out, DIST, { recursive: true })
} else if (all(DIST) !== all(out)) {
  console.error('dist/ is not the build of src/: pnpm dist')
  process.exitCode = 1
}
rmSync(out, { recursive: true, force: true })
