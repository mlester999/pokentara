/**
 * Shared shell for authentication and account pages: the Pokentara identity
 * without the game runtime — wordmark, a calm surface, one focused card
 * column and the standard build footer.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { gameBrand, gameConfig } from '@pokentara/config';
import { accountsFakeMode } from '../../lib/account-api';
import { Wordmark } from '../Wordmark';

export function AccountShell({
  title,
  intro,
  wide = false,
  children,
}: {
  title: string;
  intro?: string;
  /** Wider card for two-column layouts (onboarding, settings). */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="account-shell">
      <header className="account-shell__nav">
        <Link href="/" className="account-shell__brand" aria-label={`${gameBrand.name} home`}>
          <Wordmark size="nav" />
        </Link>
        <Link href="/" className="account-shell__home">
          Back to site
        </Link>
      </header>
      {accountsFakeMode() ? (
        <p className="account-shell__test-banner" data-testid="fake-mode-banner">
          Development test mode — accounts here are fake and reset on restart.
        </p>
      ) : null}
      <main className="account-shell__main">
        <section
          className={wide ? 'account-card account-card--wide' : 'account-card'}
          aria-labelledby="account-card-title"
        >
          <h1 id="account-card-title" className="account-card__title">
            {title}
          </h1>
          {intro ? <p className="account-card__intro">{intro}</p> : null}
          {children}
        </section>
      </main>
      <footer className="account-shell__footer">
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
