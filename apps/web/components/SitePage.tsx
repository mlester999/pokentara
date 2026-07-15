/**
 * Shared shell for the documentation routes: the same premium navigation as
 * the landing page over a calm surface background, an article column and a
 * small footer.
 */
import type { ReactNode } from 'react';
import { gameBrand, gameConfig } from '@pokentara/config';
import { siteConfig } from '../lib/site-config';
import { SiteNav } from './SiteNav';

export function SitePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="site-page">
      <SiteNav nav={siteConfig.nav} social={siteConfig.social} wallet={siteConfig.wallet} />
      <main className="site-page__main">
        <article className="site-article">
          <h1>{title}</h1>
          {children}
        </article>
      </main>
      <footer className="site-footer">
        <span>
          © {new Date().getFullYear()} {gameBrand.name}. An original world — all creatures, places
          and names are our own.
        </span>
        <span>
          {gameConfig.build.stage} · Build v{gameConfig.build.version} · Phase{' '}
          {gameConfig.build.phase} {gameConfig.build.label}
        </span>
      </footer>
    </div>
  );
}
