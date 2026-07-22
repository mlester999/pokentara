import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  noExternal: [
    '@pokentara/config',
    '@pokentara/game-core',
    '@pokentara/observability',
    '@pokentara/realtime-protocol',
    '@pokentara/world-art',
    '@pokentara/account-core',
  ],
});
