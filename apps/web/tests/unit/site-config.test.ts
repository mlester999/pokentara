import { describe, expect, it, vi } from 'vitest';
import type { WebEnv } from '../../lib/env';
import { buildSiteConfig } from '../../lib/site-config';

const VALID_MINT = 'So11111111111111111111111111111111111111112';

const baseEnv: WebEnv = {
  apiUrl: undefined,
  gameUrl: undefined,
  howToPlayUrl: undefined,
  docsUrl: undefined,
  roadmapUrl: undefined,
  discordUrl: undefined,
  xUrl: undefined,
  spectateEnabled: false,
  spectateUrl: undefined,
  showPlayerStats: false,
  playerStatsUrl: undefined,
  kensMintAddress: undefined,
  showKensMint: false,
  solanaNetwork: 'mainnet-beta',
  walletConnectEnabled: true,
  reownProjectId: undefined,
};

describe('buildSiteConfig', () => {
  it('uses internal routes for navigation by default', () => {
    const config = buildSiteConfig(baseEnv);
    expect(config.nav).toEqual({ howToPlay: '/how-to-play', docs: '/docs', roadmap: '/roadmap' });
  });

  it('allows external navigation overrides', () => {
    const config = buildSiteConfig({ ...baseEnv, docsUrl: 'https://docs.example.com' });
    expect(config.nav.docs).toBe('https://docs.example.com');
    expect(config.nav.howToPlay).toBe('/how-to-play');
  });

  it('passes the Play Now destination through from configuration', () => {
    expect(buildSiteConfig(baseEnv).playUrl).toBeUndefined();
    expect(buildSiteConfig({ ...baseEnv, gameUrl: 'https://play.example.com' }).playUrl).toBe(
      'https://play.example.com',
    );
  });

  it('hides Spectate when disabled even if a URL is configured', () => {
    const config = buildSiteConfig({
      ...baseEnv,
      spectateEnabled: false,
      spectateUrl: 'https://spectate.example.com',
    });
    expect(config.spectateUrl).toBeUndefined();
  });

  it('hides Spectate when enabled but no URL is configured', () => {
    expect(buildSiteConfig({ ...baseEnv, spectateEnabled: true }).spectateUrl).toBeUndefined();
  });

  it('shows Spectate only with flag + URL', () => {
    const config = buildSiteConfig({
      ...baseEnv,
      spectateEnabled: true,
      spectateUrl: 'https://spectate.example.com',
    });
    expect(config.spectateUrl).toBe('https://spectate.example.com');
  });

  it('omits social links that are not configured', () => {
    expect(buildSiteConfig(baseEnv).social).toEqual([]);
    const config = buildSiteConfig({ ...baseEnv, discordUrl: 'https://discord.gg/x' });
    expect(config.social).toEqual([
      { id: 'discord', label: 'Discord', url: 'https://discord.gg/x' },
    ]);
  });

  it('player statistics stay disabled without both flag and endpoint', () => {
    expect(buildSiteConfig(baseEnv).playerStats.enabled).toBe(false);
    expect(buildSiteConfig({ ...baseEnv, showPlayerStats: true }).playerStats.enabled).toBe(false);
    expect(
      buildSiteConfig({ ...baseEnv, playerStatsUrl: 'https://api.example.com/stats' }).playerStats
        .enabled,
    ).toBe(false);
    expect(
      buildSiteConfig({
        ...baseEnv,
        showPlayerStats: true,
        playerStatsUrl: 'https://api.example.com/stats',
      }).playerStats.enabled,
    ).toBe(true);
  });

  it('hides the KENS mint when the flag is off', () => {
    const config = buildSiteConfig({ ...baseEnv, kensMintAddress: VALID_MINT });
    expect(config.kensMint.address).toBeUndefined();
  });

  it('hides the KENS mint when the address is empty', () => {
    expect(buildSiteConfig({ ...baseEnv, showKensMint: true }).kensMint.address).toBeUndefined();
  });

  it('rejects an implausible KENS mint address safely (with a warning)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const config = buildSiteConfig({
      ...baseEnv,
      showKensMint: true,
      kensMintAddress: 'coming soon',
    });
    expect(config.kensMint.address).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('shows a plausible KENS mint when enabled', () => {
    const config = buildSiteConfig({
      ...baseEnv,
      showKensMint: true,
      kensMintAddress: VALID_MINT,
      solanaNetwork: 'devnet',
    });
    expect(config.kensMint.address).toBe(VALID_MINT);
    expect(config.kensMint.network).toBe('devnet');
  });

  it('enables the wallet only with flag + Reown project id', () => {
    expect(buildSiteConfig(baseEnv).wallet.enabled).toBe(false);
    expect(buildSiteConfig({ ...baseEnv, reownProjectId: 'pid' }).wallet.enabled).toBe(true);
    expect(
      buildSiteConfig({ ...baseEnv, walletConnectEnabled: false, reownProjectId: 'pid' }).wallet
        .enabled,
    ).toBe(false);
  });
});
