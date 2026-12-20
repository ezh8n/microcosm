import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
    // Typed-array snapshots are large. Bound simultaneous simulation instances.
    maxWorkers: 3,
    testTimeout: 60_000,
  },
})
