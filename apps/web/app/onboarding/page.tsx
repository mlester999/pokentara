'use client';

/**
 * Human character onboarding: the one required step between wallet
 * sign-in and Dawnroot Crossing. Establishes the profile username,
 * the character appearance and the referral foundation atomically through
 * the trusted API — a reload or retry never leaves a half-created account.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  defaultAppearance,
  validateUsername,
  USERNAME_MAX_LENGTH,
  type CharacterAppearance,
} from '@pokentara/account-core';
import { accountApi } from '../../lib/account-api';
import { accountMessage } from '../../lib/account-messages';
import { currentReturnTarget, defaultPostAuthTarget } from '../../lib/safe-return';
import { AccountShell } from '../../components/account/AccountShell';
import { AppearanceEditor } from '../../components/account/AppearanceEditor';
import { CharacterPreview } from '../../components/account/CharacterPreview';
import { GuardFallback } from '../../components/account/GuardFallback';
import { FormButton, LiveRegion, StatusMessage, TextField } from '../../components/account/fields';
import { useAccountGuard } from '../../components/account/useAccountGuard';

type Availability =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available' }
  | { state: 'unavailable'; reason: string };

const AVAILABILITY_DEBOUNCE_MS = 400;

export default function OnboardingPage() {
  const guard = useAccountGuard('authenticated');
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [availability, setAvailability] = useState<Availability>({ state: 'idle' });
  const [appearance, setAppearance] = useState<CharacterAppearance>(defaultAppearance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Debounced, cancellable availability checks — advisory only; the final
  // claim is arbitrated by the database during the atomic onboarding call.
  useEffect(() => {
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    if (username.length === 0) {
      setAvailability({ state: 'idle' });
      return;
    }
    const validation = validateUsername(username);
    if (!validation.ok) {
      setAvailability({
        state: 'unavailable',
        reason: accountMessage(`username-${validation.errors[0]}`),
      });
      return;
    }
    setAvailability({ state: 'checking' });
    debounceRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      void accountApi.usernameAvailability(username, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        if (!result.ok) {
          if (result.code !== 'aborted') setAvailability({ state: 'idle' });
          return;
        }
        setAvailability(
          result.data.available
            ? { state: 'available' }
            : {
                state: 'unavailable',
                reason: accountMessage(result.data.reason ?? 'username-taken'),
              },
        );
      });
    }, AVAILABILITY_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    };
  }, [username]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const validation = validateUsername(username);
    if (!validation.ok) {
      setUsernameError(accountMessage(`username-${validation.errors[0]}`));
      return;
    }
    setBusy(true);
    const result = await accountApi.completeOnboarding(username, appearance);
    setBusy(false);
    if (!result.ok) {
      if (result.code.startsWith('username-')) {
        setUsernameError(accountMessage(result.code));
        setAvailability({ state: 'unavailable', reason: accountMessage(result.code) });
      } else {
        setError(accountMessage(result.code));
      }
      return;
    }
    setDone(true);
    const target = currentReturnTarget() ?? defaultPostAuthTarget();
    window.setTimeout(() => {
      if (target.startsWith('/')) router.replace(target);
      else window.location.replace(target);
    }, 900);
  }

  if (guard.status !== 'ready') {
    return (
      <AccountShell title="Create your character" wide>
        <GuardFallback state={guard} />
      </AccountShell>
    );
  }

  const availabilityHint =
    availability.state === 'checking'
      ? 'Checking availability…'
      : availability.state === 'available'
        ? 'This name is available.'
        : undefined;

  return (
    <AccountShell
      title="Create your character"
      intro="Choose the name and look every traveler in Dawnroot Crossing will know you by."
      wide
    >
      <form className="onboarding" onSubmit={submit} noValidate>
        <div className="onboarding__preview">
          <CharacterPreview appearance={appearance} />
          <p className="onboarding__preview-name" data-testid="preview-name">
            {username || 'Your name'}
          </p>
        </div>
        <div className="onboarding__controls">
          <TextField
            label="Username"
            name="username"
            autoComplete="username"
            spellCheck={false}
            maxLength={USERNAME_MAX_LENGTH}
            required
            value={username}
            hint={availabilityHint ?? '3–16 characters: letters, numbers, underscore.'}
            error={
              usernameError ?? (availability.state === 'unavailable' ? availability.reason : null)
            }
            trailing={
              availability.state === 'available' ? (
                <span
                  className="account-availability account-availability--ok"
                  data-testid="username-available"
                >
                  ✓
                </span>
              ) : availability.state === 'checking' ? (
                <span
                  className="account-submit__spinner"
                  aria-hidden
                  data-testid="username-checking"
                />
              ) : null
            }
            onChange={(event) => {
              setUsername(event.target.value);
              setUsernameError(null);
            }}
          />
          <AppearanceEditor value={appearance} onChange={setAppearance} />
          <LiveRegion>
            {error ? <StatusMessage kind="error">{error}</StatusMessage> : null}
            {done ? (
              <StatusMessage kind="success">
                Welcome, {username}! Entering Dawnroot Crossing…
              </StatusMessage>
            ) : null}
          </LiveRegion>
          <FormButton busy={busy} busyLabel="Creating character…" data-testid="onboarding-submit">
            Begin your journey
          </FormButton>
        </div>
      </form>
    </AccountShell>
  );
}
