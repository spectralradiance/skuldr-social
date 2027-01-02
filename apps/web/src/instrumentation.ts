/** In the desktop app, closes the database properly when the window has closed. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.SKULDR_KEY)
    await import('./close-with-window')
}
