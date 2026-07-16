/**
 * The minimum public player data that may cross the bridge into Phaser.
 * Auth tokens, emails, ids and session objects are excluded by schema —
 * anything beyond these fields is stripped or rejected at the boundary.
 */
import { z } from 'zod';
import { appearanceSchemaV1, type CharacterAppearance } from './appearance';
import { ONBOARDING_STATUSES, type OnboardingStatus } from './onboarding';

export interface PublicPlayer {
  username: string;
  appearance: CharacterAppearance;
  onboardingStatus: OnboardingStatus;
}

const publicPlayerSchema = z.object({
  username: z.string().min(1).max(32),
  appearance: appearanceSchemaV1,
  onboardingStatus: z.enum(ONBOARDING_STATUSES),
});

export interface PublicPlayerParseResult {
  ok: boolean;
  player: PublicPlayer | null;
}

/** Parse untrusted player data; unknown fields are stripped, never kept. */
export function parsePublicPlayer(raw: unknown): PublicPlayerParseResult {
  const parsed = publicPlayerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, player: null };
  return { ok: true, player: parsed.data };
}
