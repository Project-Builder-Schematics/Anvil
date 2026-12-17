import { defineConfig } from 'vitest/config';
import { quickpickle } from 'quickpickle';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/libs/api/catalog-rules',
  plugins: [nxViteTsPaths(), quickpickle()],
  test: {
    name: 'api-catalog-rules',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['../../../docs/catalog/**/*.feature'],
    setupFiles: ['./src/steps/index.ts'],
    reporters: ['json', 'blob'],
    outputFile: {
      json: '../../../reports/rules/api-catalog.json',
      blob: '../../../reports/coverage/api-catalog/rules.blob',
    },
    coverage: {
      reportsDirectory: '../../../coverage/libs/api/catalog-rules',
      provider: 'v8' as const,
      enabled: true,
      include: ['src/**/{domain,application}/**/*.ts'],
      exclude: ['src/**/*.spec.ts'],
    },
  },
});
