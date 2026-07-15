import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SiteNav } from '../../components/SiteNav';
import type { SiteConfig } from '../../lib/site-config';

afterEach(cleanup);

const nav: SiteConfig['nav'] = { howToPlay: '/how-to-play', docs: '/docs', roadmap: '/roadmap' };
const walletOff: SiteConfig['wallet'] = {
  enabled: false,
  projectId: undefined,
  network: 'mainnet-beta',
};

describe('SiteNav', () => {
  it('renders working navigation links', () => {
    render(<SiteNav nav={nav} social={[]} wallet={walletOff} />);
    const links = screen.getAllByRole('link', { name: /how to play|docs|roadmap/i });
    expect(links.map((el) => el.getAttribute('href'))).toEqual(
      expect.arrayContaining(['/how-to-play', '/docs', '/roadmap']),
    );
  });

  it('omits social controls entirely when none are configured', () => {
    render(<SiteNav nav={nav} social={[]} wallet={walletOff} />);
    expect(screen.queryByTestId('social-discord')).toBeNull();
    expect(screen.queryByTestId('social-x')).toBeNull();
  });

  it('external social links use safe target and rel attributes', () => {
    render(
      <SiteNav
        nav={nav}
        social={[{ id: 'discord', label: 'Discord', url: 'https://discord.gg/x' }]}
        wallet={walletOff}
      />,
    );
    const link = screen.getByTestId('social-discord');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('hides the wallet control when wallet connection is disabled', () => {
    render(<SiteNav nav={nav} social={[]} wallet={walletOff} />);
    expect(screen.queryByTestId('wallet-connect')).toBeNull();
  });

  it('mobile menu opens, navigates and closes', () => {
    render(<SiteNav nav={nav} social={[]} wallet={walletOff} />);
    const button = screen.getByTestId('menu-button');
    expect(screen.queryByTestId('mobile-menu')).toBeNull();

    fireEvent.click(button);
    expect(screen.getByTestId('mobile-menu')).toBeTruthy();
    expect(button.getAttribute('aria-expanded')).toBe('true');

    // Clicking a menu link closes the menu.
    const menuLinks = screen.getByTestId('mobile-menu').querySelectorAll<HTMLAnchorElement>('a');
    fireEvent.click(menuLinks[0]!);
    expect(screen.queryByTestId('mobile-menu')).toBeNull();
  });

  it('Escape closes the mobile menu and restores focus to the menu button', () => {
    render(<SiteNav nav={nav} social={[]} wallet={walletOff} />);
    fireEvent.click(screen.getByTestId('menu-button'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('mobile-menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('menu-button'));
  });
});
