import { defineConfig } from 'vitest/config';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';
import { nxCopyAssetsPlugin } from '@nx/vite/plugins/nx-copy-assets.plugin';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/libs/api/notifications',
  plugins: [nxViteTsPaths(), nxCopyAssetsPlugin(['*.md'])],
  test: {
    name: 'api-notifications',
    watch: false,
    passWithNoTests: true,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default', 'blob'],
    outputFile: {
      blob: '../../../reports/coverage/api-notifications/specs.blob',
    },
    coverage: {
      reportsDirectory: '../../../coverage/libs/api/notifications',
      provider: 'v8' as const,
      enabled: true,
      // Adapters, controllers and wiring hold no domain logic; the coverage is on the inner rings.
      include: ['src/**/{domain,application}/**/*.ts'],
      exclude: ['src/**/*.spec.ts'],
    },
  },
}));
