import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, win32 } from 'node:path'

// `bun run build` names this folder in %USERPROFILE%\.claude\hooks\sounds-app.path,
// so /sound app finds the window when the mod runs from a marketplace cache,
// where no sounds-app sits beside it. One line: the absolute path, with no
// trailing separator, space or newline.

export const appPathFileOf = (home: string) => join(home, '.claude', 'hooks', 'sounds-app.path')

export async function writeAppPath(home: string, appDir: string): Promise<string> {
  const file = appPathFileOf(home)
  const dir = win32.resolve(appDir).replace(/\\+$/, '')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, dir, 'utf8')
  return file
}
