import { z } from 'zod';
import { resolveClientAuthMode, type ClientAuthResolution } from '@pokentara/account-core';

/**
 * Validated public environment for the website.
 *
 * Every value here is optional and public by design — the landing page must
 * render fully without any of them. Invalid optional values are dropped with
 * a warning rather than crashing the page. Secrets and privileged values
 * (service keys, private RPC credentials) must never appear in NEXT_PUBLIC
 * variables or in this module.
 *
 * NOTE: Next.js inlines NEXT_PUBLIC_* variables at build time only when they
 * are accessed as static `process.env.NEXT_PUBLIC_X` expressions, which is
 * why each variable is referenced literally below.
 */

const urlSchema = z.string().url();

function optionalUrl(name: string, raw: string | undefined): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  const parsed = urlSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn(`[pokentara/web] Ignoring invalid ${name}:`, parsed.error.issues[0]?.message);
    return undefined;
  }
  return parsed.data;
}

function flag(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return defaultValue;
}

const solanaNetworkSchema = z.enum(['mainnet-beta', 'devnet', 'testnet']);
export type SolanaNetwork = z.infer<typeof solanaNetworkSchema>;

function solanaNetwork(raw: string | undefined): SolanaNetwork {
  const parsed = solanaNetworkSchema.safeParse(raw ?? 'mainnet-beta');
  if (!parsed.success) {
    console.warn('[pokentara/web] Ignoring invalid NEXT_PUBLIC_SOLANA_NETWORK, using mainnet-beta');
    return 'mainnet-beta';
  }
  return parsed.data;
}

export interface WebEnv {
  /** Pokentara API origin; account features render only when configured. */
  apiUrl: string | undefined;
  gameUrl: string | undefined;
  howToPlayUrl: string | undefined;
  docsUrl: string | undefined;
  roadmapUrl: string | undefined;
  discordUrl: string | undefined;
  xUrl: string | undefined;
  spectateEnabled: boolean;
  spectateUrl: string | undefined;
  showPlayerStats: boolean;
  playerStatsUrl: string | undefined;
  kensMintAddress: string | undefined;
  showKensMint: boolean;
  solanaNetwork: SolanaNetwork;
  walletConnectEnabled: boolean;
  reownProjectId: string | undefined;
}

export const webEnv: WebEnv = {
  apiUrl: optionalUrl('NEXT_PUBLIC_API_URL', process.env.NEXT_PUBLIC_API_URL),
  gameUrl: optionalUrl('NEXT_PUBLIC_GAME_URL', process.env.NEXT_PUBLIC_GAME_URL),
  howToPlayUrl: optionalUrl('NEXT_PUBLIC_HOW_TO_PLAY_URL', process.env.NEXT_PUBLIC_HOW_TO_PLAY_URL),
  docsUrl: optionalUrl('NEXT_PUBLIC_DOCS_URL', process.env.NEXT_PUBLIC_DOCS_URL),
  roadmapUrl: optionalUrl('NEXT_PUBLIC_ROADMAP_URL', process.env.NEXT_PUBLIC_ROADMAP_URL),
  discordUrl: optionalUrl('NEXT_PUBLIC_DISCORD_URL', process.env.NEXT_PUBLIC_DISCORD_URL),
  xUrl: optionalUrl('NEXT_PUBLIC_X_URL', process.env.NEXT_PUBLIC_X_URL),
  spectateEnabled: flag(process.env.NEXT_PUBLIC_SPECTATE_ENABLED, false),
  spectateUrl: optionalUrl('NEXT_PUBLIC_SPECTATE_URL', process.env.NEXT_PUBLIC_SPECTATE_URL),
  showPlayerStats: flag(process.env.NEXT_PUBLIC_SHOW_PLAYER_STATS, false),
  playerStatsUrl: optionalUrl(
    'NEXT_PUBLIC_PLAYER_STATS_URL',
    process.env.NEXT_PUBLIC_PLAYER_STATS_URL,
  ),
  kensMintAddress: process.env.NEXT_PUBLIC_KENS_MINT_ADDRESS || undefined,
  showKensMint: flag(process.env.NEXT_PUBLIC_SHOW_KENS_MINT, false),
  solanaNetwork: solanaNetwork(process.env.NEXT_PUBLIC_SOLANA_NETWORK),
  walletConnectEnabled: flag(process.env.NEXT_PUBLIC_WALLET_CONNECT_ENABLED, true),
  reownProjectId: process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || undefined,
};

/**
 * Explicit authentication mode (NEXT_PUBLIC_POKENTARA_AUTH_MODE) — never
 * inferred from NEXT_PUBLIC_API_URL. In a production bundle anything but a
 * fully configured `hosted` mode resolves to `misconfigured`: the landing
 * page still renders, but every account surface fails closed with a clear
 * configuration-error state instead of pretending accounts don't exist.
 */
export const webAuthMode: ClientAuthResolution = resolveClientAuthMode({
  rawMode: process.env.NEXT_PUBLIC_POKENTARA_AUTH_MODE,
  apiUrl: webEnv.apiUrl,
  production: process.env.NODE_ENV === 'production',
});
