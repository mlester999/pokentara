'use client';

/**
 * Public KENS mint-address row. The parent renders this only when the
 * feature flag is on AND the configured address passed plausibility
 * validation — this component never invents, pads or placeholder-fills an
 * address. Copy uses the full configured value; the visual form is
 * truncated. Success feedback is text + icon (not color alone) and is
 * announced politely to screen readers.
 */
import { useEffect, useRef, useState } from 'react';
import { gameBrand } from '@pokentara/config';
import { truncateAddress } from '../lib/solana';

export function KensMintRow({ address, network }: { address: string; network: string }) {
  const [copied, setCopied] = useState(false);
  const resetRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
      resetRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the full address remains in the title attr.
    }
  };

  return (
    <div className="kens-mint" data-testid="kens-mint">
      <span className="kens-mint__label">
        {gameBrand.token.name} Mint
        <span className="kens-mint__ca" aria-hidden>
          CA
        </span>
      </span>
      <code className="kens-mint__address" title={address}>
        {truncateAddress(address, 6)}
      </code>
      <span className="kens-mint__network">{network}</span>
      <button
        className="kens-mint__copy"
        onClick={copy}
        aria-label={`Copy the full ${gameBrand.token.name} mint address`}
        data-testid="kens-copy"
      >
        {copied ? (
          <>
            <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden>
              <path d="M2 7.5 5.5 11 12 3.5" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
            Copied
          </>
        ) : (
          <>
            <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden>
              <rect
                x="4.5"
                y="4.5"
                width="8"
                height="8"
                rx="1.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M9.5 4.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
            Copy
          </>
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? 'Mint address copied to clipboard' : ''}
      </span>
    </div>
  );
}
