/**
 * Centralized branding configuration for Pokentara.
 *
 * Every app and service must read branding values from this module instead of
 * hardcoding names, symbols, URLs or colors. Changing the game identity should
 * only ever require edits here.
 */
export const gameBrand = {
  name: 'Pokentara',
  shortName: 'Pokentara',
  description: 'An original 2D creature-collecting browser MMO.',
  tagline: 'Explore. Bond. Discover.',
  logo: {
    /** Inline SVG mark shipped with each app under /public. */
    faviconPath: '/favicon.svg',
  },
  website: {
    metaTitleSuffix: ' — Pokentara',
  },
  social: {
    /** No public channels exist yet; keep empty rather than faking links. */
    links: [] as ReadonlyArray<{ label: string; url: string }>,
  },
  support: {
    /** No support channel exists yet; populated in a later phase. */
    email: null as string | null,
  },
  token: {
    name: 'KENS',
    symbol: 'KENS',
    displaySymbol: '$KENS',
  },
  softCurrency: {
    name: 'Gold',
    symbol: 'GOLD',
    displaySymbol: 'GOLD',
  },
  referral: {
    queryParameter: 'ref',
    minimumLength: 3,
    maximumLength: 12,
  },
  chain: {
    /** Blockchain integration is deferred to a later approved phase. */
    enabled: false,
    network: null as string | null,
    contractAddress: null as string | null,
    decimals: null as number | null,
  },
  colors: {
    surface: '#101623',
    surfaceRaised: '#18202f',
    surfaceSunken: '#0b101a',
    border: '#2a3547',
    accent: '#e0a458',
    accentSoft: '#f0c98d',
    positive: '#5fbf77',
    danger: '#e06058',
    textPrimary: '#eef2f7',
    textSecondary: '#a7b2c4',
  },
  fonts: {
    /**
     * System stacks only for Phase 1 — no external font requests. A licensed
     * display font can replace `display` later without touching app code.
     */
    display: "'Avenir Next', 'Segoe UI', system-ui, -apple-system, sans-serif",
    body: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    mono: "ui-monospace, 'SF Mono', 'Cascadia Mono', monospace",
  },
} as const;

export type GameBrand = typeof gameBrand;
