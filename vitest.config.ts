import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@okaybase/protocol/crypto': path.resolve(__dirname, 'packages/protocol/dist/crypto.js'),
      '@okaybase/protocol': path.resolve(__dirname, 'packages/protocol/dist/index.js'),
      '@okaybase/runtime-core': path.resolve(__dirname, 'packages/runtime-core/dist/index.js'),
      '@okaybase/cli': path.resolve(__dirname, 'packages/cli/dist/index.js'),
      '@okaybase/sdk': path.resolve(__dirname, 'packages/sdk/dist/index.js'),
    },
  },
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
    include: [
      'packages/*/test/**/*.test.ts',
      'apps/*/test/**/*.test.ts',
      'tests/**/*.test.ts',
    ],
  },
})
