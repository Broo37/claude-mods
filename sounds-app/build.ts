// Bundles the app into dist/: main and preload for Electron's Node side
// (electron itself left out), the renderer for the window, and the page.
import { copyFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = import.meta.dir
const out = join(root, 'dist')
await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

const fail = (what: string, logs: unknown[]) => {
  for (const log of logs) console.error(log)
  throw new Error(`build failed: ${what}`)
}

const node = await Bun.build({
  entrypoints: [join(root, 'src/main.ts'), join(root, 'src/preload.ts')],
  outdir: out,
  target: 'node',
  format: 'cjs',
  external: ['electron'],
})
if (!node.success) fail('main and preload', node.logs)

const web = await Bun.build({
  entrypoints: [join(root, 'src/renderer.ts')],
  outdir: out,
  target: 'browser',
  format: 'iife',
})
if (!web.success) fail('renderer', web.logs)

for (const file of ['index.html', 'style.css']) await copyFile(join(root, 'src', file), join(out, file))
console.log('built dist/')
