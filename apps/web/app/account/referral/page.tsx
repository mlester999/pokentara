'use client';

/**
 * Referral settings: the account's real referral code, the public
 * /?ref=CODE link with copy feedback, the custom-code editor under the
 * server-enforced 30-day cooldown, and the real attribution-backed count.
 * No earnings, rewards or leaderboards exist yet, so none are shown.
 */
import { useEffect, useState, type FormEvent } from 'react';
import {
  cooldownRemainingDays,
  validateCustomReferralCode,
  CUSTOM_REFERRAL_MAX_LENGTH,
} from '@pokentara/account-core';
import { accountApi, type ReferralState } from '../../../lib/account-api';
import { accountMessage } from '../../../lib/account-messages';
import { AccountShell } from '../../../components/account/AccountShell';
import { AccountNav } from '../../../components/account/AccountNav';
import { GuardFallback } from '../../../components/account/GuardFallback';
import {
  FormButton,
  LiveRegion,
  StatusMessage,
  TextField,
} from '../../../components/account/fields';
import { useAccountGuard } from '../../../components/account/useAccountGuard';

export default function ReferralSettingsPage() {
  const guard = useAccountGuard('onboarded');
  const [referral, setReferral] = useState<ReferralState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [customCode, setCustomCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);

  useEffect(() => {
    if (guard.status !== 'ready') return;
    const controller = new AbortController();
    void accountApi.referral(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.code !== 'aborted') setLoadError(accountMessage(result.code));
        return;
      }
      setReferral(result.data);
    });
    return () => controller.abort();
  }, [guard.status]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const cooldownDays = referral?.codeChangedAt
    ? cooldownRemainingDays(Date.parse(referral.codeChangedAt), Date.now())
    : 0;

  async function copyLink() {
    if (!referral?.referralUrl) return;
    try {
      await navigator.clipboard.writeText(referral.referralUrl);
      setCopied(true);
    } catch {
      setLoadError('Copying is not available in this browser. Select the link text instead.');
    }
  }

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    if (codeBusy) return;
    setCodeNotice(null);
    const validation = validateCustomReferralCode(customCode);
    if (!validation.ok) {
      setCodeError(accountMessage(`referral-${validation.errors[0]}`));
      return;
    }
    setCodeBusy(true);
    const result = await accountApi.changeReferralCode(customCode);
    setCodeBusy(false);
    if (!result.ok) {
      setCodeError(accountMessage(result.code));
      return;
    }
    setReferral((current) =>
      current
        ? {
            ...current,
            referralCode: result.data.referralCode,
            referralUrl: current.referralUrl
              ? current.referralUrl.replace(/ref=.*$/, `ref=${result.data.referralCode}`)
              : current.referralUrl,
            codeChangedAt: new Date().toISOString(),
          }
        : current,
    );
    setCustomCode('');
    setCodeNotice('Your referral code has been updated. Your old code stays reserved for you.');
  }

  if (guard.status !== 'ready') {
    return (
      <AccountShell title="Referral" wide>
        <GuardFallback state={guard} />
      </AccountShell>
    );
  }

  return (
    <AccountShell title="Referral" wide>
      <AccountNav />
      {loadError ? <StatusMessage kind="error">{loadError}</StatusMessage> : null}
      {!referral && !loadError ? (
        <div className="account-guard" role="status">
          <span className="account-submit__spinner" aria-hidden />
          <span>Loading your referral details…</span>
        </div>
      ) : null}

      {referral ? (
        <div className="account-sections">
          <section className="account-section" aria-labelledby="referral-link">
            <h2 id="referral-link" className="account-section__title">
              Your referral link
            </h2>
            <dl className="account-facts">
              <div className="account-facts__row">
                <dt>Code</dt>
                <dd data-testid="referral-code">{referral.referralCode ?? '—'}</dd>
              </div>
              <div className="account-facts__row">
                <dt>Travelers referred</dt>
                <dd data-testid="referral-count">{referral.referralCount}</dd>
              </div>
            </dl>
            {referral.referralUrl ? (
              <div className="account-copyrow">
                <code className="account-copyrow__value" data-testid="referral-url">
                  {referral.referralUrl}
                </code>
                <button
                  type="button"
                  className="account-copyrow__button"
                  onClick={() => void copyLink()}
                  data-testid="copy-referral"
                >
                  {copied ? 'Copied ✓' : 'Copy link'}
                </button>
              </div>
            ) : null}
            <LiveRegion>
              {copied ? <StatusMessage kind="success">Referral link copied.</StatusMessage> : null}
            </LiveRegion>
          </section>

          <section className="account-section" aria-labelledby="referral-custom">
            <h2 id="referral-custom" className="account-section__title">
              Custom code
            </h2>
            <form className="account-form" onSubmit={submitCode} noValidate>
              <TextField
                label="New referral code"
                name="referral-code"
                autoComplete="off"
                spellCheck={false}
                maxLength={CUSTOM_REFERRAL_MAX_LENGTH}
                value={customCode}
                error={codeError}
                hint={
                  cooldownDays > 0
                    ? `Referral codes can change once every 30 days — next change in ${cooldownDays} day${cooldownDays === 1 ? '' : 's'}.`
                    : '3–12 characters: letters and numbers. Shown uppercase. Changeable once every 30 days.'
                }
                disabled={cooldownDays > 0}
                onChange={(event) => {
                  setCustomCode(event.target.value);
                  setCodeError(null);
                }}
              />
              <LiveRegion>
                {codeNotice ? <StatusMessage kind="success">{codeNotice}</StatusMessage> : null}
              </LiveRegion>
              <FormButton
                busy={codeBusy}
                busyLabel="Claiming…"
                disabled={cooldownDays > 0 || customCode.length === 0}
              >
                Claim custom code
              </FormButton>
            </form>
          </section>
        </div>
      ) : null}
    </AccountShell>
  );
}
