/**
 * Small premium dialogue panel for Phase 1 NPC talk and object inspection.
 * Deliberately not a full dialogue system: linear lines, advance, close.
 */
import { useEffect, useState } from 'react';
import type { DialoguePayload } from '../game/bridge';
import { dispatchOverlay } from '../game/bridge';

export function DialoguePanel({ payload }: { payload: DialoguePayload }) {
  const [index, setIndex] = useState(0);
  const line = payload.lines[Math.min(index, payload.lines.length - 1)];
  const isLast = index >= payload.lines.length - 1;

  // Reset when a different conversation opens.
  useEffect(() => {
    setIndex(0);
  }, [payload]);

  const advance = () => {
    if (isLast) dispatchOverlay({ type: 'CLOSE_MODAL' });
    else setIndex((i) => i + 1);
  };

  // E advances dialogue, matching the interaction key.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'KeyE' && !event.repeat) {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="dialogue" data-testid="dialogue-panel">
      <div
        className="dialogue__panel pk-panel"
        role="dialog"
        aria-modal="true"
        aria-label={payload.speaker}
      >
        <header className="dialogue__speaker">
          <span className={`dialogue__badge dialogue__badge--${payload.kind}`} aria-hidden>
            {payload.kind === 'npc' ? (
              <svg viewBox="0 0 16 16" width="12" height="12">
                <path d="M2 3h12v8H8l-3 3v-3H2z" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="12" height="12">
                <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
          </span>
          {payload.speaker}
        </header>
        <p className="dialogue__text" data-testid="dialogue-text">
          {line}
        </p>
        <footer className="dialogue__footer">
          <span
            className="dialogue__pages"
            aria-label={`Line ${index + 1} of ${payload.lines.length}`}
          >
            {payload.lines.map((_, i) => (
              <span
                key={i}
                className={`dialogue__dot ${i <= index ? 'dialogue__dot--seen' : ''}`}
                aria-hidden
              />
            ))}
          </span>
          <button
            className="pk-button pk-button--primary dialogue__continue"
            onClick={advance}
            data-testid="dialogue-continue"
          >
            {isLast ? 'Close' : 'Continue'}
            <kbd className="dialogue__kbd">E</kbd>
          </button>
        </footer>
      </div>
    </div>
  );
}
