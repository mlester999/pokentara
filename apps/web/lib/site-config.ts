import type { WebEnv } from './env';
import { webEnv } from './env';
import { isPlausibleSolanaAddress } from './solana';

/**
 * Resolved site configuration consumed by the landing page. Built once from
 * the validated environment; components receive it (or slices of it) as
 * props so they stay pure and unit-testable with injected variants.
 */

export interface SocialLink {
  id: 'discord' | 'x';
  label: string;
  url: string;
}

export interface SiteConfig {
  /** Play Now destination; undefined hides the primary CTA honestly. */
  playUrl: string | undefined;
  /** Spectate destination; defined only when enabled AND configured. */
  spectateUrl: string | undefined;
  /** Navigation destinations — internal routes unless overridden by env. */
  nav: { howToPlay: string; docs: string; roadmap: string };
  social: SocialLink[];
  kensMint: {
    /** Defined only when the flag is on AND the address is plausible. */
    address: string | undefined;
    network: WebEnv['solanaNetwork'];
  };
  playerStats: {
    /** True only when the flag is on AND a validated endpoint exists. */
    enabled: boolean;
    url: string | undefined;
  };
  wallet: {
    /** True only when the flag is on AND a Reown project id is configured. */
    enabled: boolean;
    projectId: string | undefined;
    network: WebEnv['solanaNetwork'];
  };
}

export function buildSiteConfig(env: WebEnv): SiteConfig {
  const social: SocialLink[] = [];
  if (env.discordUrl) social.push({ id: 'discord', label: 'Discord', url: env.discordUrl });
  if (env.xUrl) social.push({ id: 'x', label: 'X (Twitter)', url: env.xUrl });

  const mintPlausible = isPlausibleSolanaAddress(env.kensMintAddress);
  if (env.showKensMint && env.kensMintAddress && !mintPlausible) {
    console.warn(
      '[pokentara/web] NEXT_PUBLIC_KENS_MINT_ADDRESS is not a plausible Solana address; hiding the mint row.',
    );
  }

  return {
    playUrl: env.gameUrl,
    spectateUrl: env.spectateEnabled ? env.spectateUrl : undefined,
    nav: {
      howToPlay: env.howToPlayUrl ?? '/how-to-play',
      docs: env.docsUrl ?? '/docs',
      roadmap: env.roadmapUrl ?? '/roadmap',
    },
    social,
    kensMint: {
      address: env.showKensMint && mintPlausible ? env.kensMintAddress : undefined,
      network: env.solanaNetwork,
    },
    playerStats: {
      enabled: env.showPlayerStats && env.playerStatsUrl !== undefined,
      url: env.playerStatsUrl,
    },
    wallet: {
      enabled: env.walletConnectEnabled && env.reownProjectId !== undefined,
      projectId: env.reownProjectId,
      network: env.solanaNetwork,
    },
  };
}

/** The real site configuration for this build. */
export const siteConfig: SiteConfig = buildSiteConfig(webEnv);
