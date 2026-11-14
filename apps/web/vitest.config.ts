import path from 'node:path'
import base from '@norn-apps/config/vitest'
import { defineConfig, mergeConfig } from 'vitest/config'

export default mergeConfig(
  base,
  defineConfig({
    resolve: { alias: { '@': path.join(import.meta.dirname, 'src') } },
  }),
)
