import { defineConfig } from 'vitest/config';

// Tests run in Node against the real engine and the real uploaded workbook.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30000 },
});
