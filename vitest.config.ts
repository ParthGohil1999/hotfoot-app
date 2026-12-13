import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/lib/agent/__tests__/**/*.test.ts',
      'src/lib/inference/__tests__/**/*.test.ts',
      'src/lib/models/__tests__/**/*.test.ts',
      'src/lib/capabilities/__tests__/**/*.test.ts',
      'src/lib/schedule/__tests__/**/*.test.ts',
      'src/lib/mail/__tests__/**/*.test.ts',
      'src/lib/voice/__tests__/**/*.test.ts',
      'src/lib/research/*.test.ts',
    ],
    css: false,
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
