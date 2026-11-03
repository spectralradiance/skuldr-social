import path from 'node:path'
import type { NextConfig } from 'next'

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: trace dependencies from the repo root so the standalone build is complete.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  serverExternalPackages: ['@electric-sql/pglite'],
}

export default config
