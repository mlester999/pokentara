'use client';

/**
 * Premium top navigation over the hero: wordmark + Pre-Alpha badge on the
 * left, section links in the middle, social links and the optional wallet
 * control on the right. Below the collapse breakpoint the links and socials
 * move into a real mobile menu (button-operated, Escape-closable, closes
 * after navigation); the logo and wallet control stay visible.
 */
import { useEffect, useRef, useState } from 'react';
import { gameConfig } from '@pokentara/config';
import type { SiteConfig } from '../lib/site-config';
import { Wordmark } from './Wordmark';
import { WalletArea } from './wallet/WalletArea';

export interface SiteNavProps {
  nav: SiteConfig['nav'];
  social: SiteConfig['social'];
  wallet: SiteConfig['wallet'];
}

function isExternal(url: string): boolean {
  return /^https?:\/\//.test(url);
}

function NavLink({
  href,
  label,
  onNavigate,
}: {
  href: string;
  label: string;
  onNavigate?: () => void;
}) {
  const external = isExternal(href);
  return (
    <a
      className="site-nav__link"
      href={href}
      onClick={onNavigate}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {label}
    </a>
  );
}

export function SiteNav({ nav, social, wallet }: SiteNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = (restoreFocus: boolean) => {
    setMenuOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu(true);
    };
    window.addEventListener('keydown', onKey);
    menuRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const links = [
    { href: nav.howToPlay, label: 'How to Play' },
    { href: nav.docs, label: 'Docs' },
    { href: nav.roadmap, label: 'Roadmap' },
  ];

  return (
    <header className="site-nav" data-testid="site-nav">
      <div className="site-nav__left">
        <a className="site-nav__brand" href="/" aria-label="Pokentara home">
          <Wordmark />
        </a>
        <span className="pk-chip site-nav__stage" data-testid="stage-badge">
          {gameConfig.build.stage}
        </span>
      </div>

      <nav className="site-nav__links" aria-label="Main">
        {links.map((link) => (
          <NavLink key={link.label} href={link.href} label={link.label} />
        ))}
      </nav>

      <div className="site-nav__right">
        <div className="site-nav__social">
          {social.map((item) => (
            <a
              key={item.id}
              className="site-nav__social-link"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={item.label}
              data-testid={`social-${item.id}`}
            >
              {item.id === 'discord' ? 'Discord' : 'X'}
            </a>
          ))}
        </div>

        <WalletArea
          enabled={wallet.enabled}
          projectId={wallet.projectId}
          network={wallet.network}
        />

        <button
          ref={menuButtonRef}
          className="site-nav__menu-button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          data-testid="menu-button"
          onClick={() => (menuOpen ? closeMenu(false) : setMenuOpen(true))}
        >
          <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden>
            {menuOpen ? (
              <path d="M3 3l12 12M15 3 3 15" stroke="currentColor" strokeWidth="2" fill="none" />
            ) : (
              <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="2" />
            )}
          </svg>
        </button>
      </div>

      {menuOpen ? (
        <div className="site-menu-backdrop" onPointerDown={() => closeMenu(false)}>
          <div
            className="site-menu pk-panel"
            id="site-menu"
            ref={menuRef}
            role="dialog"
            aria-label="Site menu"
            data-testid="mobile-menu"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <nav className="site-menu__links" aria-label="Main">
              {links.map((link) => (
                <NavLink
                  key={link.label}
                  href={link.href}
                  label={link.label}
                  onNavigate={() => closeMenu(false)}
                />
              ))}
            </nav>
            {social.length > 0 ? (
              <div className="site-menu__social">
                {social.map((item) => (
                  <a
                    key={item.id}
                    className="pk-button pk-button--ghost"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => closeMenu(false)}
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </header>
  );
}
