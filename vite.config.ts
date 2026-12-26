import { continuityData } from './scripts/continuity-data.ts'
import { longData } from './scripts/long-data.ts'
import { languageData } from './scripts/language-data.ts'
import { defineConfig } from 'vitest/config'
import { politicsData } from './scripts/politics-data.ts'

export default defineConfig({
  base: './',
  define: { __MICROCOSM_M5__:JSON.stringify(politicsData()),
    __MICROCOSM_M6__:JSON.stringify(languageData()),
    __MICROCOSM_M75__:JSON.stringify(continuityData()),
    __MICROCOSM_M7__:JSON.stringify(longData()) },
  test: {
    include: ['tests/**/*.test.ts'],
    // Typed-array snapshots are large. Bound simultaneous simulation instances.
    maxWorkers: 3,
    testTimeout: 60_000,
  },
})
