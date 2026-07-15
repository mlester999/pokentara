/**
 * How to Play: the real Phase 1 controls for keyboard and touch. Reached
 * from the Game Menu; documents only systems that actually exist.
 */
import { dispatchOverlay } from '../game/bridge';
import { Modal } from './Modal';

export function HowToPlay() {
  return (
    <Modal
      title="How to Play"
      onClose={() => dispatchOverlay({ type: 'CLOSE_MODAL' })}
      onBack={() => dispatchOverlay({ type: 'ESCAPE' })}
      testId="how-to-play"
    >
      <div className="how-to-play">
        <h3>Keyboard</h3>
        <dl>
          <div>
            <dt>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd>
            </dt>
            <dd>Move</dd>
          </div>
          <div>
            <dt>
              <kbd>Shift</kbd>
            </dt>
            <dd>Hold to run</dd>
          </div>
          <div>
            <dt>
              <kbd>E</kbd>
            </dt>
            <dd>Interact — talk, inspect, enter doors</dd>
          </div>
          <div>
            <dt>
              <kbd>Esc</kbd>
            </dt>
            <dd>Game Menu / close the top panel</dd>
          </div>
        </dl>

        <h3>Touch</h3>
        <dl>
          <div>
            <dt>Joystick</dt>
            <dd>Lower left — tilt to walk, push to the edge to run</dd>
          </div>
          <div>
            <dt>Action button</dt>
            <dd>Lower right — appears when something is in reach</dd>
          </div>
        </dl>

        <p className="how-to-play__note">
          Pokentara is an online world: the Game Menu never pauses the world around you — it only
          holds your own character still while it is open.
        </p>
      </div>
    </Modal>
  );
}
