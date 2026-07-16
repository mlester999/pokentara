import { z } from 'zod';
import { resolveClientAuthMode, type ClientAuthResolution } from '@pokentara/account-core';

const optionalUrl = z.preprocess(
  (v) => (v === '' || v === undefined ? undefined : v),
  z.string().url().optional(),
);

const schema = z.object({
  webUrl: optionalUrl,
  /** Pokentara API origin; required by the hosted and fake auth modes. */
  apiUrl: optionalUrl,
});

/**
 * Validated client environment. Optional URLs that fail validation are
 * dropped with a warning instead of crashing the game.
 */
export const gameEnv: { webUrl: string | undefined; apiUrl: string | undefined } = (() => {
  const parsed = schema.safeParse({
    webUrl: import.meta.env.VITE_WEB_URL,
    apiUrl: import.meta.env.VITE_API_URL,
  });
  if (!parsed.success) {
    console.warn('[pokentara/game] Ignoring invalid environment values:', parsed.error.issues);
    return { webUrl: undefined, apiUrl: undefined };
  }
  return { webUrl: parsed.data.webUrl, apiUrl: parsed.data.apiUrl };
})();

/**
 * Explicit authentication mode (VITE_POKENTARA_AUTH_MODE). Never inferred
 * from VITE_API_URL. Production bundles resolve anything but a fully
 * configured `hosted` mode to `misconfigured`, which the account gate
 * treats as fail-closed — there is no Wanderer fallback in production.
 */
export const gameAuthMode: ClientAuthResolution = (() => {
  const resolution = resolveClientAuthMode({
    rawMode: import.meta.env.VITE_POKENTARA_AUTH_MODE as string | undefined,
    apiUrl: gameEnv.apiUrl,
    production: import.meta.env.PROD,
  });
  if (resolution.mode === 'disabled' && resolution.defaulted) {
    console.info(
      '[pokentara/game] VITE_POKENTARA_AUTH_MODE not set; running in the local development ' +
        'Wanderer mode. Set the mode to "fake" or "hosted" for account features.',
    );
  }
  if (resolution.mode === 'fake') {
    console.info('[pokentara/game] FAKE authentication mode (development harness).');
  }
  if (resolution.mode === 'misconfigured') {
    console.error('[pokentara/game] Authentication misconfigured:', resolution.problems);
  }
  return resolution;
})();
