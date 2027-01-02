import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const BLOCK = 512

/** One file or folder's header in a tar file. Postgres's own paths all fit in it. */
function header(name: string, size: number, isFolder: boolean) {
  const block = Buffer.alloc(BLOCK)
  const octal = (n: number, digits: number) => n.toString(8).padStart(digits, '0') + '\0'
  block.write(name, 0, 100, 'utf8')
  block.write(octal(isFolder ? 0o700 : 0o600, 7), 100)
  block.write(octal(0, 7), 108)
  block.write(octal(0, 7), 116)
  block.write(octal(size, 11), 124)
  block.write(octal(0, 11), 136)
  block.write(' '.repeat(8), 148)
  block.write(isFolder ? '5' : '0', 156)
  block.write('ustar\x0000', 257)
  const sum = block.reduce((total, byte) => total + byte, 0)
  block.write(octal(sum, 6) + ' ', 148)
  return block
}

/**
 * The embedded database's folder as PGlite takes one in memory. The folder itself is one
 * program's at a time, so this is how to look in it while Skuldr may be open: what was being
 * written just then is finished from the database's own log, as after a power cut. It holds
 * sign-ins too, so it's never written down anywhere else.
 */
export async function copyOfDatabase(folder: string): Promise<Blob> {
  const parts: Buffer[] = []
  const add = async (path: string) => {
    for (const entry of await readdir(join(folder, path), { withFileTypes: true })) {
      const name = `${path}/${entry.name}`
      if (entry.isDirectory()) {
        parts.push(header(name, 0, true))
        await add(name)
      } else if (entry.isFile() && entry.name !== 'postmaster.pid') {
        const data = await readFile(join(folder, name))
        parts.push(header(name, data.length, false), data)
        parts.push(Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK))
      }
    }
  }
  await add('')
  return new Blob([...parts, Buffer.alloc(2 * BLOCK)] as BlobPart[])
}
