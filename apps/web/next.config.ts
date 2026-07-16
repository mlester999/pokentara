import type { NextConfig } from 'next';

// Build-time fail-closed guard: a production build may never carry the fake
// or disabled authentication mode. (A missing mode is allowed to build —
// account surfaces then fail closed at runtime with a configuration-error
// state, and the public landing page stays fully usable; see lib/env.ts.)
if (process.env.NODE_ENV === 'production') {
  const authMode = (process.env.NEXT_PUBLIC_POKENTARA_AUTH_MODE ?? '').trim().toLowerCase();
  if (authMode === 'fake' || authMode === 'disabled') {
    throw new Error(
      `NEXT_PUBLIC_POKENTARA_AUTH_MODE="${authMode}" is not allowed in a production build. ` +
        'Production requires "hosted" (or unset, which fails closed at runtime).',
    );
  }
  if (authMode === 'hosted' && !process.env.NEXT_PUBLIC_API_URL) {
    throw new Error(
      'NEXT_PUBLIC_POKENTARA_AUTH_MODE="hosted" requires NEXT_PUBLIC_API_URL in a production build.',
    );
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ['@pokentara/config', '@pokentara/ui'],
};

export default nextConfig;
