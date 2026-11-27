import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { appPathFileOf, writeAppPath } from '../src/app-path'

let home = ''

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'sounds-app-path-'))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

test('the path file sits in .claude\\hooks under the home folder', () => {
  expect(appPathFileOf(home)).toBe(join(home, '.claude', 'hooks', 'sounds-app.path'))
})

test("the build writes the app folder's absolute path, one line, nothing trailing, making the folder", async () => {
  await writeAppPath(home, 'D:/src/claude-mods/sounds-app/')
  expect(await readFile(appPathFileOf(home), 'utf8')).toBe('D:\\src\\claude-mods\\sounds-app')
})

test('a second build writes the same file again', async () => {
  await writeAppPath(home, 'D:\\old\\sounds-app')
  await writeAppPath(home, 'D:\\new\\sounds-app')
  expect(await readFile(appPathFileOf(home), 'utf8')).toBe('D:\\new\\sounds-app')
})
