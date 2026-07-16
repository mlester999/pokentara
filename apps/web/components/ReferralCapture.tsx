'use client';

/**
 * Invisible landing referral capture. When the page is opened as
 * /?ref=CODE the code is posted once to the trusted API, which validates
 * it and sets the HttpOnly first-touch attribution cookie (30 days,
 * SameSite=Lax, Secure in production). The landing page renders exactly
 * the same whether the code is valid, invalid or absent — and nothing
 * about the referrer is ever readable in the browser.
 */
import { useEffect, useRef } from 'react';
import { isWellFormedReferralCode } from '@pokentara/account-core';
import { accountApi, accountsConfigured } from '../lib/account-api';

export function ReferralCapture() {
  const firedRef = useRef(false);

  useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    if (!accountsConfigured()) return;
    const code = new URLSearchParams(window.location.search).get('ref');
    if (!code || !isWellFormedReferralCode(code)) return;
    // Fire-and-forget: capture must never delay or break the landing page.
    void accountApi.captureReferral(code);
  }, []);

  return null;
}
