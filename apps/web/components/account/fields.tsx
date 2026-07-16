'use client';

/**
 * Accessible form primitives shared by every account page: labelled text
 * fields, async status messaging (aria-live) and a submit button with a
 * real loading state.
 */
import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  hint?: string;
  /** Extra content rendered inside the field row (e.g. availability). */
  trailing?: ReactNode;
}

export function TextField({ label, error, hint, trailing, ...input }: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="account-field">
      <label className="account-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="account-field__row">
        <input
          id={id}
          className={error ? 'account-input account-input--invalid' : 'account-input'}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...input}
        />
        {trailing}
      </div>
      {hint ? (
        <p id={hintId} className="account-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="account-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function StatusMessage({
  kind,
  children,
}: {
  kind: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  return (
    <p
      className={`account-status account-status--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
      data-testid={`status-${kind}`}
    >
      {children}
    </p>
  );
}

/** Polite live region announcing async progress to assistive tech. */
export function LiveRegion({ children }: { children: ReactNode }) {
  return (
    <div aria-live="polite" className="account-live">
      {children}
    </div>
  );
}

export function FormButton({
  busy,
  busyLabel,
  children,
  ...button
}: {
  busy: boolean;
  busyLabel: string;
  children: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="submit" className="account-submit" disabled={busy || button.disabled} {...button}>
      {busy ? (
        <>
          <span className="account-submit__spinner" aria-hidden />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
