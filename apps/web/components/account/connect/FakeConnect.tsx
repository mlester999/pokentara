'use client';

/**
 * FAKE-MODE signer (development and test only; production builds reject the
 * fake auth mode outright). Fetches a deterministic dev wallet fixture from
 * the fake API harness and signs the server challenge with a REAL ed25519
 * signature in the browser — the server verification path is identical to
 * production. No fixture key exists in this bundle; it is served only by
 * the dev harness.
 */
import { useEffect, useMemo, useState } from 'react';
import { webEnv } from '../../../lib/env';
import { ConnectFlow } from './ConnectFlow';
import type { WalletSigner } from './signer';

interface FakeWalletFixture {
  label: string;
  address: string;
  seedHex: string;
}

export default function FakeConnect() {
  const [fixture, setFixture] = useState<FakeWalletFixture | null>(null);
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Persona selection for tests: /auth/connect?wallet=onboarded|fresh|third
    setError(null);
  }, []);

  const signer = useMemo<WalletSigner>(
    () => ({
      status,
      address: status === 'connected' ? (fixture?.address ?? null) : null,
      error,
      connect: () => {
        setError(null);
        setStatus('connecting');
        const label = new URLSearchParams(window.location.search).get('wallet') ?? 'onboarded';
        void fetch(`${webEnv.apiUrl}/testing/fake-wallet?label=${encodeURIComponent(label)}`)
          .then(async (response) => {
            if (!response.ok) throw new Error('fixture-unavailable');
            const data = (await response.json()) as FakeWalletFixture;
            setFixture(data);
            setStatus('connected');
          })
          .catch(() => {
            setStatus('disconnected');
            setError('The fake wallet harness is not reachable. Is the dev API running?');
          });
      },
      disconnect: () => {
        setFixture(null);
        setStatus('disconnected');
      },
      signMessage: async (message: string) => {
        if (!fixture) throw new Error('wallet-not-connected');
        // Dynamic import keeps the signing library out of the initial bundle.
        const { ed25519 } = await import('@noble/curves/ed25519.js');
        const seed = Uint8Array.from(
          fixture.seedHex.match(/.{2}/g)!.map((byte) => parseInt(byte, 16)),
        );
        const signature = ed25519.sign(new TextEncoder().encode(message), seed);
        return btoa(String.fromCharCode(...signature));
      },
    }),
    [status, fixture, error],
  );

  return <ConnectFlow signer={signer} />;
}
