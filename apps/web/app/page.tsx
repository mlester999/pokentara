import { gameBrand, gameConfig } from '@pokentara/config';
import { HeroActions } from '../components/HeroActions';
import { HeroScene } from '../components/HeroScene';
import { HeroStatus } from '../components/HeroStatus';
import { KensMintRow } from '../components/KensMintRow';
import { ReferralCapture } from '../components/ReferralCapture';
import { SiteNav } from '../components/SiteNav';
import { Wordmark } from '../components/Wordmark';
import { siteConfig } from '../lib/site-config';

/**
 * Landing page: one full-viewport hero over the living Dawnroot Crossing
 * scene. Every optional row (Spectate, player statistics, KENS mint,
 * wallet) renders only when its real configuration exists — nothing here is
 * faked or disabled-but-visible.
 */
export default function HomePage() {
  return (
    <div className="hero" data-testid="hero">
      <ReferralCapture />
      <HeroScene />
      <div className="hero__scrim" aria-hidden />

      <SiteNav nav={siteConfig.nav} social={siteConfig.social} wallet={siteConfig.wallet} />

      <main className="hero__content">
        <h1 className="hero__title">
          <Wordmark size="hero" />
        </h1>
        <p className="hero__tagline">
          Explore a living world, bond with original creatures and journey together in a
          browser-based multiplayer adventure.
        </p>

        <HeroActions playUrl={siteConfig.playUrl} spectateUrl={siteConfig.spectateUrl} />
        <HeroStatus enabled={siteConfig.playerStats.enabled} url={siteConfig.playerStats.url} />

        {siteConfig.kensMint.address ? (
          <KensMintRow
            address={siteConfig.kensMint.address}
            network={siteConfig.kensMint.network}
          />
        ) : null}
      </main>

      <footer className="hero__footer">
        <span>
          © {new Date().getFullYear()} {gameBrand.name}. An original world.
        </span>
        <span>
          Build v{gameConfig.build.version} · Phase {gameConfig.build.phase}{' '}
          {gameConfig.build.label}
        </span>
      </footer>
    </div>
  );
}
