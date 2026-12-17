import { defineConfig } from 'vitest/config';
import { quickpickle } from 'quickpickle';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/libs/api/ordering-rules',
  plugins: [nxViteTsPaths(), quickpickle()],
  test: {
    name: 'api-ordering-rules',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['../../../docs/ordering/**/*.feature'],
    setupFiles: ['./src/steps/index.ts'],
    reporters: ['json', 'blob'],
    outputFile: {
      json: '../../../reports/rules/api-ordering.json',
      blob: '../../../reports/coverage/api-ordering/rules.blob',
    },
    coverage: {
      reportsDirectory: '../../../coverage/libs/api/ordering-rules',
      provider: 'v8' as const,
      enabled: true,
      include: ['src/**/{domain,application}/**/*.ts'],
      exclude: ['src/**/*.spec.ts'],
    },
  },
});
