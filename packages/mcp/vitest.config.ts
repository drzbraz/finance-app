import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts'], // stdio wiring, verified manually over stdio (initialize, tools/list, tools/call)
      thresholds: { lines: 95, statements: 95, branches: 90, functions: 95 },
    },
  },
});
