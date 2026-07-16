import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  // Workspace packages ship TypeScript source, so bundle them into dist.
  noExternal: ['@pokentara/config', '@pokentara/observability', '@pokentara/account-core'],
});
