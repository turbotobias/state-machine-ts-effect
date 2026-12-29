import { NodeFileSystem } from '@effect/platform-node'
import { expect, it } from '@effect/vitest'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as String from 'effect/String'

import * as machine from '../src/index.ts'
import { invite } from './invite.ts'

it.effect('nobody gets in late', () =>
  Effect.gen(function* () {
    const moves = yield* machine.prove(invite)
    expect(moves).toMatchInlineSnapshot(`
      "New on Send -> Sent @due + Mail
      Sent @due on Accept -> Accepted + Welcome
      Sent @due on Late -> Expired"
    `)
  }),
)

it.effect('the readme shows this machine', () =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem
    const read = (name: string) => files.readFileString(`${import.meta.dirname}/${name}`)
    const machine = yield* read('invite.ts')
    const readme = yield* read('../README.md')
    const name = '@turbotobias/state-machine-ts-effect'
    expect(readme).toContain(String.replace('../src/index.ts', name)(machine))
  }).pipe(Effect.provide(NodeFileSystem.layer)),
)
