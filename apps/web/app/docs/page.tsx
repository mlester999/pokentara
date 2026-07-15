import type { Metadata } from 'next';
import { gameBrand, gameConfig } from '@pokentara/config';
import { SitePage } from '../../components/SitePage';
import { siteConfig } from '../../lib/site-config';

export const metadata: Metadata = {
  title: `Docs${gameBrand.website.metaTitleSuffix}`,
};

export default function DocsPage() {
  return (
    <SitePage title="Documentation">
      <p>
        {gameBrand.name} is an original top-down 2D creature-collecting browser MMO, built in the
        open one verified milestone at a time. This page documents what the current build actually
        contains — nothing listed here is mocked or simulated.
      </p>

      <h2>Current build</h2>
      <p>
        {gameConfig.build.stage} · v{gameConfig.build.version} · Phase {gameConfig.build.phase}:{' '}
        {gameConfig.build.label}
      </p>
      <ul>
        <li>
          <strong>Original world foundation.</strong> {gameConfig.world.starterMapName}, an original
          development town with layered terrain, collision, occlusion and ambient animation. All
          artwork is project-original, generated procedurally — no borrowed assets.
        </li>
        <li>
          <strong>Responsive game runtime.</strong> A crisp pixel-art runtime that adapts to
          desktop, tablet and mobile browsers, with walking and running on both keyboard and touch
          controls.
        </li>
        <li>
          <strong>Premium interface base.</strong> A consistent interface language — HUD, pause and
          settings with local persistence — designed for readability on every screen size.
        </li>
      </ul>

      <h2>Play</h2>
      <p>
        Controls and current activities are documented on the{' '}
        <a href={siteConfig.nav.howToPlay}>How to Play</a> page. Planned systems and sequencing live
        on the <a href={siteConfig.nav.roadmap}>roadmap</a>.
      </p>

      <h2>Originality</h2>
      <p>
        Every creature, character, place and name in {gameBrand.name} is original intellectual
        property. The world you see — including this site&apos;s living background — is painted by
        the project&apos;s own procedural art pipeline.
      </p>
    </SitePage>
  );
}
