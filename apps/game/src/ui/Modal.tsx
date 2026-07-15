/**
 * Primary modal shell: backdrop, viewport-margin-safe panel, internal
 * scrolling, focus trap and focus restoration. Escape is handled by the
 * global keyboard module through the overlay reducer.
 */
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  /** Back arrow shown when this modal returns to a parent (settings → menu). */
  onBack?: () => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, testId, onBack }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus();
    }

    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute('disabled'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', trap);
    return () => {
      window.removeEventListener('keydown', trap);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel pk-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
        tabIndex={-1}
        data-testid={testId}
      >
        <header className="modal-panel__header">
          {onBack ? (
            <button className="modal-icon-button" onClick={onBack} aria-label="Back">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                <path d="M10 2 4 8l6 6" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          ) : (
            <span className="modal-panel__spacer" aria-hidden />
          )}
          <h2>{title}</h2>
          <button
            className="modal-icon-button"
            onClick={onClose}
            aria-label="Close"
            data-testid={testId ? `${testId}-close` : undefined}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
              <path d="M3 3l10 10M13 3 3 13" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </header>
        <div className="modal-panel__body">{children}</div>
      </div>
    </div>
  );
}
