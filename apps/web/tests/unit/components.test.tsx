import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeroActions } from '../../components/HeroActions';
import { HeroStatus } from '../../components/HeroStatus';
import { KensMintRow } from '../../components/KensMintRow';

const VALID_MINT = 'So11111111111111111111111111111111111111112';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubClipboard() {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  return writeText;
}

describe('HeroActions', () => {
  it('Play Now uses the configured game URL', () => {
    render(<HeroActions playUrl="https://play.example.com" spectateUrl={undefined} />);
    expect(screen.getByTestId('play-now')).toHaveProperty('href', 'https://play.example.com/');
    expect(screen.queryByTestId('spectate')).toBeNull();
  });

  it('shows an honest chip instead of a fake button when no game URL exists', () => {
    render(<HeroActions playUrl={undefined} spectateUrl={undefined} />);
    expect(screen.queryByTestId('play-now')).toBeNull();
    expect(screen.getByTestId('play-unavailable').textContent).toContain('not open yet');
  });

  it('renders Spectate only when a destination is configured', () => {
    render(
      <HeroActions playUrl="https://play.example.com" spectateUrl="https://watch.example.com" />,
    );
    expect(screen.getByTestId('spectate')).toHaveProperty('href', 'https://watch.example.com/');
  });
});

describe('HeroStatus', () => {
  it('shows the stage badge when statistics are disabled', () => {
    render(<HeroStatus enabled={false} url={undefined} />);
    expect(screen.getByTestId('hero-stage').textContent).toContain('Pre-Alpha');
    expect(screen.queryByTestId('player-stats')).toBeNull();
  });

  it('renders real validated statistics when enabled', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              onlinePlayers: 7,
              dailyActivePlayers: 42,
              generatedAt: new Date().toISOString(),
            }),
          ),
      ),
    );
    render(<HeroStatus enabled={true} url="https://api.example.com/stats" />);
    await waitFor(() => expect(screen.getByTestId('player-stats')).toBeTruthy());
    expect(screen.getByTestId('player-stats').textContent).toContain('7');
    expect(screen.getByTestId('player-stats').textContent).toContain('42');
  });

  it('falls back to the badge on a malformed response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"onlinePlayers":-4}')),
    );
    render(<HeroStatus enabled={true} url="https://api.example.com/stats" />);
    // Give the fetch a tick to resolve; the badge must remain.
    await waitFor(() => expect(screen.getByTestId('hero-stage')).toBeTruthy());
    expect(screen.queryByTestId('player-stats')).toBeNull();
  });
});

describe('KensMintRow', () => {
  it('shows a truncated address and copies the full value', async () => {
    const writeText = stubClipboard();
    render(<KensMintRow address={VALID_MINT} network="mainnet-beta" />);
    expect(screen.getByTestId('kens-mint').textContent).toContain('So1111…111112');
    expect(screen.getByTestId('kens-mint').textContent).not.toContain(VALID_MINT);

    fireEvent.click(screen.getByTestId('kens-copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(VALID_MINT));
    await waitFor(() => expect(screen.getByTestId('kens-copy').textContent).toContain('Copied'));
  });
});
