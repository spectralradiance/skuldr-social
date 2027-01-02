import { spawn } from 'node:child_process'
import { cp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'

/**
 * `node desktop/run.ts` opens the app on what `next build apps/web` last made. With --build it only
 * puts together what the app runs on: dist-server, the web app with just the packages it uses, and
 * dist-desktop, the window.
 */
const root = join(import.meta.dirname, '..')
const made = join(root, 'apps', 'web', '.next')
const server = join(root, 'dist-server')
const DATABASE = '@electric-sql/pglite'

await rm(server, { recursive: true, force: true })
await cp(join(made, 'standalone'), server, {
  recursive: true,
  // It links to some packages, by where they are here.
  dereference: true,
  // Next.js puts settings files in its copy, and they hold keys.
  filter: (path) => !/[\\/]\.env[^\\/]*$/.test(path),
})
await cp(join(made, 'static'), join(server, 'apps', 'web', '.next', 'static'), { recursive: true })

await build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: 'warn',
  ssr: { noExternal: true },
  resolve: { alias: { '@': join(root, 'apps', 'web', 'src') } },
  build: {
    ssr: true,
    outDir: 'dist-desktop',
    target: 'node24',
    rolldownOptions: {
      input: { main: 'desktop/main.ts', assistant: 'apps/web/src/assistant.ts' },
      external: ['electron', DATABASE],
      // It loads files of its own, so it's used from where the web app's server has it.
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        paths: { [DATABASE]: `../dist-server/node_modules/${DATABASE}/dist/index.js` },
      },
    },
  },
})

if (!process.argv.includes('--build')) {
  const { default: electron } = await import('electron')
  // In Node, the package is the path of the program, though its types describe the program's API.
  const child = spawn(electron as unknown as string, [root], { stdio: 'inherit' })
  child.on('exit', (code) => (process.exitCode = code ?? 0))
}
