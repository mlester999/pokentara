import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  // Build-time fail-closed guard: a production bundle may never carry the
  // fake or disabled authentication mode. (A missing mode is allowed to
  // build — the bundle then fails closed at runtime with a configuration
  // error, never Wanderer mode; see src/env.ts.)
  if (command === 'build' && mode === 'production') {
    const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
    const authMode = (
      process.env.VITE_POKENTARA_AUTH_MODE ??
      fileEnv.VITE_POKENTARA_AUTH_MODE ??
      ''
    )
      .trim()
      .toLowerCase();
    if (authMode === 'fake' || authMode === 'disabled') {
      throw new Error(
        `VITE_POKENTARA_AUTH_MODE="${authMode}" is not allowed in a production build. ` +
          'Production requires "hosted" (or unset, which fails closed at runtime).',
      );
    }
    const apiUrl = process.env.VITE_API_URL ?? fileEnv.VITE_API_URL ?? '';
    if (authMode === 'hosted' && apiUrl === '') {
      throw new Error(
        'VITE_POKENTARA_AUTH_MODE="hosted" requires VITE_API_URL in a production build.',
      );
    }
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1600,
      rollupOptions: {
        output: {
          manualChunks: {
            phaser: ['phaser'],
          },
        },
      },
    },
  };
});
