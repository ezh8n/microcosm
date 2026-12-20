import { defineConfig } from 'vitest/config'
import { politicsData } from './scripts/politics-data.ts'

export default defineConfig({
  base: './',
  define: { __MICROCOSM_M5__:JSON.stringify(politicsData()) },
  test: {
    include: ['tests/**/*.test.ts'],
    // Typed-array snapshots are large. Bound simultaneous simulation instances.
    maxWorkers: 3,
    testTimeout: 60_000,
  },
})
