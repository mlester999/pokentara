'use client';

/**
 * Wallet UI: a Connect Wallet button while disconnected, a truncated-address
 * button with a small popover (copy / disconnect) while connected. Pure
 * presentation over the WalletBoundary — no wallet-framework imports.
 */
import { useEffect, useRef, useState } from 'react';
import { accountApi, accountsConfigured } from '../../lib/account-api';
import { truncateAddress } from '../../lib/solana';
import { useWalletBoundary } from './boundary';

export function WalletControl() {
  const wallet = useWalletBoundary();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const copyResetRef = useRef<number | null>(null);

  const connected = wallet?.status === 'connected' && wallet.address;

  // Close the popover on Escape or on any pointer press outside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    // Capture phase so the page-level Escape handling never runs first.
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  useEffect(
    () => () => {
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
    },
    [],
  );

  if (!wallet) return null;

  if (!connected) {
    const connecting = wallet.status === 'connecting';
    return (
      <div className="wallet" ref={rootRef}>
        <button
          className="pk-button wallet__connect"
          data-testid="wallet-connect"
          onClick={() => {
            if (!connecting) wallet.connect();
          }}
          disabled={connecting}
          aria-busy={connecting}
        >
          {connecting ? 'Connecting…' : 'Connect Wallet'}
        </button>
        {wallet.error ? (
          <p className="wallet__error" role="status" data-testid="wallet-error">
            {wallet.error}
          </p>
        ) : null}
      </div>
    );
  }

  const address = wallet.address!;
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
      copyResetRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be unavailable; the full address stays selectable.
    }
  };

  return (
    <div className="wallet" ref={rootRef}>
      <button
        ref={triggerRef}
        className="pk-button wallet__connected"
        data-testid="wallet-address"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Wallet ${truncateAddress(address)} — open wallet menu`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="wallet__dot" aria-hidden />
        {truncateAddress(address)}
      </button>

      {open ? (
        <div
          className="wallet__popover pk-panel"
          role="dialog"
          aria-label="Connected wallet"
          data-testid="wallet-popover"
        >
          <p className="wallet__popover-address" title="Connected public address">
            {truncateAddress(address, 6)}
          </p>
          <button
            className="pk-button wallet__popover-action"
            onClick={copyAddress}
            data-testid="wallet-copy"
          >
            {copied ? 'Copied ✓' : 'Copy Address'}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copied ? 'Address copied to clipboard' : ''}
          </span>
          <button
            className="pk-button pk-button--ghost wallet__popover-action"
            data-testid="wallet-disconnect"
            onClick={() => {
              wallet.disconnect();
              // Explicitly disconnecting the wallet also ends the Pokentara
              // session (first-version rule: no authenticated play survives
              // an explicit disconnect). Fire-and-forget; without a session
              // the API simply answers signed-out.
              if (accountsConfigured()) void accountApi.signOut();
              setOpen(false);
            }}
          >
            Disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}
