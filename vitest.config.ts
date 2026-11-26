import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/sim/__tests__/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000
  }
})
