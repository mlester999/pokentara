import { z } from 'zod';

const schema = z.object({
  webUrl: z.preprocess(
    (v) => (v === '' || v === undefined ? undefined : v),
    z.string().url().optional(),
  ),
});

/**
 * Validated client environment. Optional values that fail validation are
 * dropped with a warning instead of crashing the game.
 */
export const gameEnv: { webUrl: string | undefined } = (() => {
  const parsed = schema.safeParse({ webUrl: import.meta.env.VITE_WEB_URL });
  if (!parsed.success) {
    console.warn('[pokentara/game] Ignoring invalid VITE_WEB_URL:', parsed.error.issues);
    return { webUrl: undefined };
  }
  return { webUrl: parsed.data.webUrl };
})();
