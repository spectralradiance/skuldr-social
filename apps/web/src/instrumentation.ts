/** In the desktop app, closes the database properly when the window has closed. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.SKULDR_KEY) return
  const { parentPort } = process as unknown as {
    parentPort?: { on(event: 'message', heard: (e: { data: unknown }) => void): void }
  }
  parentPort?.on('message', ({ data }) => {
    if (data !== 'close') return
    void import('./db').then(({ closeDb }) => closeDb()).finally(() => process.exit(0))
  })
}
