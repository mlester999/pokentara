'use client';

/**
 * Profile settings: username change under the
 * server-enforced 30-day cooldown, and the character appearance editor.
 * Every mutation goes through the audited API — nothing here is decorative.
 */
import { useEffect, useState, type FormEvent } from 'react';
import {
  cooldownRemainingDays,
  defaultAppearance,
  validateUsername,
  USERNAME_MAX_LENGTH,
  type CharacterAppearance,
} from '@pokentara/account-core';
import { accountApi, type ProfileState } from '../../lib/account-api';
import { accountMessage } from '../../lib/account-messages';
import { AccountShell } from '../../components/account/AccountShell';
import { AccountNav } from '../../components/account/AccountNav';
import { AppearanceEditor } from '../../components/account/AppearanceEditor';
import { CharacterPreview } from '../../components/account/CharacterPreview';
import { GuardFallback } from '../../components/account/GuardFallback';
import { FormButton, LiveRegion, StatusMessage, TextField } from '../../components/account/fields';
import { useAccountGuard } from '../../components/account/useAccountGuard';

export default function ProfileSettingsPage() {
  const guard = useAccountGuard('onboarded');
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newUsername, setNewUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameNotice, setUsernameNotice] = useState<string | null>(null);
  const [usernameBusy, setUsernameBusy] = useState(false);

  const [appearance, setAppearance] = useState<CharacterAppearance>(defaultAppearance);
  const [appearanceDirty, setAppearanceDirty] = useState(false);
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const [appearanceNotice, setAppearanceNotice] = useState<string | null>(null);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  useEffect(() => {
    if (guard.status !== 'ready') return;
    const controller = new AbortController();
    void accountApi.profile(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.code !== 'aborted') setLoadError(accountMessage(result.code));
        return;
      }
      setProfile(result.data);
      if (result.data.appearance) setAppearance(result.data.appearance);
    });
    return () => controller.abort();
  }, [guard.status]);

  const cooldownDays = profile?.usernameChangedAt
    ? cooldownRemainingDays(Date.parse(profile.usernameChangedAt), Date.now())
    : 0;

  async function submitUsername(event: FormEvent) {
    event.preventDefault();
    if (usernameBusy) return;
    setUsernameNotice(null);
    const validation = validateUsername(newUsername);
    if (!validation.ok) {
      setUsernameError(accountMessage(`username-${validation.errors[0]}`));
      return;
    }
    setUsernameBusy(true);
    const result = await accountApi.changeUsername(newUsername);
    setUsernameBusy(false);
    if (!result.ok) {
      setUsernameError(accountMessage(result.code));
      return;
    }
    setProfile((current) =>
      current
        ? {
            ...current,
            username: newUsername,
            usernameChangedAt: new Date().toISOString(),
          }
        : current,
    );
    setNewUsername('');
    setUsernameNotice('Your username has been updated.');
  }

  async function submitAppearance(event: FormEvent) {
    event.preventDefault();
    if (appearanceBusy) return;
    setAppearanceNotice(null);
    setAppearanceError(null);
    setAppearanceBusy(true);
    const result = await accountApi.updateAppearance(appearance);
    setAppearanceBusy(false);
    if (!result.ok) {
      setAppearanceError(accountMessage(result.code));
      return;
    }
    setAppearanceDirty(false);
    setAppearanceNotice('Your look has been saved. It will greet you in Dawnroot Crossing.');
  }

  if (guard.status !== 'ready') {
    return (
      <AccountShell title="Profile" wide>
        <GuardFallback state={guard} />
      </AccountShell>
    );
  }

  return (
    <AccountShell title="Profile" wide>
      <AccountNav />
      {loadError ? <StatusMessage kind="error">{loadError}</StatusMessage> : null}
      {!profile && !loadError ? (
        <div className="account-guard" role="status">
          <span className="account-submit__spinner" aria-hidden />
          <span>Loading your profile…</span>
        </div>
      ) : null}

      {profile ? (
        <div className="account-sections">
          <section className="account-section" aria-labelledby="profile-identity">
            <h2 id="profile-identity" className="account-section__title">
              Identity
            </h2>
            <dl className="account-facts">
              <div className="account-facts__row">
                <dt>Username</dt>
                <dd data-testid="profile-username">{profile.username}</dd>
              </div>
            </dl>
            <form className="account-form" onSubmit={submitUsername} noValidate>
              <TextField
                label="New username"
                name="username"
                autoComplete="off"
                spellCheck={false}
                maxLength={USERNAME_MAX_LENGTH}
                value={newUsername}
                error={usernameError}
                hint={
                  cooldownDays > 0
                    ? `Usernames can change once every 30 days — next change in ${cooldownDays} day${cooldownDays === 1 ? '' : 's'}.`
                    : '3–16 characters: letters, numbers, underscore. Changeable once every 30 days.'
                }
                disabled={cooldownDays > 0}
                onChange={(event) => {
                  setNewUsername(event.target.value);
                  setUsernameError(null);
                }}
              />
              <LiveRegion>
                {usernameNotice ? (
                  <StatusMessage kind="success">{usernameNotice}</StatusMessage>
                ) : null}
              </LiveRegion>
              <FormButton
                busy={usernameBusy}
                busyLabel="Saving…"
                disabled={cooldownDays > 0 || newUsername.length === 0}
              >
                Change username
              </FormButton>
            </form>
          </section>

          <section className="account-section" aria-labelledby="profile-appearance">
            <h2 id="profile-appearance" className="account-section__title">
              Appearance
            </h2>
            <form className="onboarding" onSubmit={submitAppearance} noValidate>
              <div className="onboarding__preview">
                <CharacterPreview appearance={appearance} />
              </div>
              <div className="onboarding__controls">
                <AppearanceEditor
                  value={appearance}
                  onChange={(next) => {
                    setAppearance(next);
                    setAppearanceDirty(true);
                    setAppearanceNotice(null);
                  }}
                />
                <LiveRegion>
                  {appearanceNotice ? (
                    <StatusMessage kind="success">{appearanceNotice}</StatusMessage>
                  ) : null}
                  {appearanceError ? (
                    <StatusMessage kind="error">{appearanceError}</StatusMessage>
                  ) : null}
                </LiveRegion>
                <FormButton
                  busy={appearanceBusy}
                  busyLabel="Saving…"
                  disabled={!appearanceDirty}
                  data-testid="save-appearance"
                >
                  Save appearance
                </FormButton>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </AccountShell>
  );
}
