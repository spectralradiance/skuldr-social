import { closeDb } from './db'
import { stopPreview } from './lib/pages/commands'

/** What Electron gives a process that a window has started. */
const { parentPort } = process as unknown as {
  parentPort?: { on(event: 'message', heard: (e: { data: unknown }) => void): void }
}
parentPort?.on('message', ({ data }) => {
  if (data === 'close')
    void Promise.allSettled([closeDb(), stopPreview()]).finally(() => process.exit(0))
})
