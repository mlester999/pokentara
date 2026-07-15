/**
 * Full-viewport fade veil for map transitions. Always mounted (opacity 0)
 * so CSS transitions animate reliably; while a transition runs it also
 * swallows pointer input over the whole game viewport. The small loading
 * mark appears only when map activation genuinely takes long enough
 * (transitionStore.showLoading), never as a decorative delay.
 */
import { gameBrand } from '@pokentara/config';
import { transitionStore } from '../game/bridge';
import { useStoreState } from './hooks';

export function TransitionOverlay() {
  const transition = useStoreState(transitionStore);
  const active = transition.phase !== 'idle';
  const dark = transition.phase === 'fading-out' || transition.phase === 'loading';

  return (
    <div
      className={`transition-veil ${active ? 'transition-veil--active' : ''}`}
      style={{ opacity: dark ? 1 : 0, transitionDuration: `${transition.fadeMs}ms` }}
      data-testid="transition-veil"
      data-phase={transition.phase}
      aria-hidden={!transition.showLoading}
    >
      {transition.showLoading ? (
        <div className="transition-veil__loading" role="status" aria-live="polite">
          <span className="transition-veil__dot" aria-hidden />
          <span className="transition-veil__label">{gameBrand.name}</span>
        </div>
      ) : null}
    </div>
  );
}
