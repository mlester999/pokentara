/**
 * WalletControl tests against a mocked WalletBoundary. No real wallet or
 * wallet extension is involved anywhere in this file — and no test here
 * claims otherwise.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WalletBoundary } from '../../components/wallet/boundary';
import { WalletBoundaryProvider } from '../../components/wallet/boundary';
import { WalletControl } from '../../components/wallet/WalletControl';
import { accountApi, accountsConfigured } from '../../lib/account-api';

// Account API boundary: configured mode with an observable signOut. The
// explicit-disconnect rule (disconnect also ends the Pokentara session) is
// asserted against this mock — no real API is involved.
vi.mock('../../lib/account-api', () => ({
  accountsConfigured: vi.fn(() => true),
  accountApi: { signOut: vi.fn(async () => ({ ok: true, data: { status: 'signed-out' } })) },
}));

const ADDRESS = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeBoundary(overrides: Partial<WalletBoundary> = {}): WalletBoundary {
  return {
    status: 'disconnected',
    address: null,
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    ...overrides,
  };
}

function renderWallet(boundary: WalletBoundary | null) {
  return render(
    <WalletBoundaryProvider value={boundary}>
      <WalletControl />
    </WalletBoundaryProvider>,
  );
}

function stubClipboard() {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  return writeText;
}

describe('WalletControl', () => {
  it('renders nothing without a boundary (wallet disabled)', () => {
    renderWallet(null);
    expect(screen.queryByTestId('wallet-connect')).toBeNull();
    expect(screen.queryByTestId('wallet-address')).toBeNull();
  });

  it('disconnected: Connect Wallet triggers the boundary connect', () => {
    const boundary = makeBoundary();
    renderWallet(boundary);
    fireEvent.click(screen.getByTestId('wallet-connect'));
    expect(boundary.connect).toHaveBeenCalledOnce();
  });

  it('connecting: button is busy and duplicate clicks are prevented', () => {
    const boundary = makeBoundary({ status: 'connecting' });
    renderWallet(boundary);
    const button = screen.getByTestId('wallet-connect') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Connecting');
    fireEvent.click(button);
    expect(boundary.connect).not.toHaveBeenCalled();
  });

  it('shows a non-sensitive error from a rejected connection', () => {
    renderWallet(makeBoundary({ error: 'Wallet connection failed. Please try again.' }));
    expect(screen.getByTestId('wallet-error').textContent).toContain('failed');
  });

  it('connected (restored state): shows the truncated address, never the full key', () => {
    renderWallet(makeBoundary({ status: 'connected', address: ADDRESS }));
    const button = screen.getByTestId('wallet-address');
    expect(button.textContent).toContain('EPjF…Dt1v');
    expect(button.textContent).not.toContain(ADDRESS);
  });

  it('popover: copy address copies the complete public address', async () => {
    const writeText = stubClipboard();
    renderWallet(makeBoundary({ status: 'connected', address: ADDRESS }));
    fireEvent.click(screen.getByTestId('wallet-address'));
    fireEvent.click(screen.getByTestId('wallet-copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(ADDRESS));
    await waitFor(() => expect(screen.getByTestId('wallet-copy').textContent).toContain('Copied'));
  });

  it('popover: disconnect calls the boundary, ends the session, and closes the popover', () => {
    const boundary = makeBoundary({ status: 'connected', address: ADDRESS });
    renderWallet(boundary);
    fireEvent.click(screen.getByTestId('wallet-address'));
    fireEvent.click(screen.getByTestId('wallet-disconnect'));
    expect(boundary.disconnect).toHaveBeenCalledOnce();
    // First-version rule: explicit disconnect revokes the Pokentara session.
    expect(accountApi.signOut).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('wallet-popover')).toBeNull();
  });

  it('popover: disconnect skips the session call when accounts are not configured', () => {
    vi.mocked(accountsConfigured).mockReturnValueOnce(false);
    const boundary = makeBoundary({ status: 'connected', address: ADDRESS });
    renderWallet(boundary);
    fireEvent.click(screen.getByTestId('wallet-address'));
    fireEvent.click(screen.getByTestId('wallet-disconnect'));
    expect(boundary.disconnect).toHaveBeenCalledOnce();
    expect(accountApi.signOut).not.toHaveBeenCalled();
  });

  it('popover: Escape closes it and restores trigger focus', async () => {
    renderWallet(makeBoundary({ status: 'connected', address: ADDRESS }));
    fireEvent.click(screen.getByTestId('wallet-address'));
    expect(screen.getByTestId('wallet-popover')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('wallet-popover')).toBeNull());
    expect(document.activeElement).toBe(screen.getByTestId('wallet-address'));
  });
});
