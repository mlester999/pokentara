/**
 * Settings: only options that genuinely work in Phase 1. Every change
 * applies immediately and persists locally. Audio has three real
 * categories — master, music and sound effects (interface sounds share the
 * sound-effect category); each has a 0–100 slider and an independent mute
 * that never erases the saved volume.
 */
import type { InterfaceScale, TouchControlMode } from '@pokentara/game-core';
import { interfaceScales, touchControlModes } from '@pokentara/game-core';
import { dispatchOverlay, settingsStore } from '../game/bridge';
import { Modal } from './Modal';
import { useStoreState } from './hooks';

const TOUCH_LABELS: Record<TouchControlMode, string> = {
  auto: 'Auto',
  visible: 'Visible',
  hidden: 'Hidden',
};

interface VolumeRowProps {
  id: string;
  label: string;
  hint: string;
  volume: number;
  muted: boolean;
  onVolume: (volume: number) => void;
  onMuted: (muted: boolean) => void;
}

function VolumeRow({ id, label, hint, volume, muted, onVolume, onMuted }: VolumeRowProps) {
  return (
    <div className="settings__row">
      <div className="settings__meta">
        <span className="settings__label" id={`${id}-label`}>
          {label}
        </span>
        <span className="settings__hint">{hint}</span>
      </div>
      <div className="volume-control">
        <input
          className="volume-control__slider"
          type="range"
          min={0}
          max={100}
          step={1}
          value={volume}
          aria-labelledby={`${id}-label`}
          aria-valuetext={`${volume} of 100`}
          onChange={(event) => onVolume(Number(event.target.value))}
          data-testid={`${id}-slider`}
        />
        <span className="volume-control__value" data-testid={`${id}-value`} aria-hidden>
          {volume}
        </span>
        <button
          role="switch"
          aria-checked={muted}
          aria-label={`Mute ${label.toLowerCase()}`}
          className={`mute-button ${muted ? 'mute-button--on' : ''}`}
          onClick={() => onMuted(!muted)}
          data-testid={`${id}-mute`}
        >
          {muted ? 'Muted' : 'Mute'}
        </button>
      </div>
    </div>
  );
}

export function SettingsPanel() {
  const settings = useStoreState(settingsStore);

  return (
    <Modal
      title="Settings"
      onClose={() => dispatchOverlay({ type: 'CLOSE_MODAL' })}
      onBack={() => dispatchOverlay({ type: 'ESCAPE' })}
      testId="settings-panel"
    >
      <div className="settings">
        <h3 className="settings__section">Audio</h3>

        <VolumeRow
          id="setting-master"
          label="Master volume"
          hint="Everything the game plays."
          volume={settings.masterVolume}
          muted={settings.masterMuted}
          onVolume={(masterVolume) => settingsStore.set({ masterVolume })}
          onMuted={(masterMuted) => settingsStore.set({ masterMuted })}
        />
        <VolumeRow
          id="setting-music"
          label="Music"
          hint="Area background music."
          volume={settings.musicVolume}
          muted={settings.musicMuted}
          onVolume={(musicVolume) => settingsStore.set({ musicVolume })}
          onMuted={(musicMuted) => settingsStore.set({ musicMuted })}
        />
        <VolumeRow
          id="setting-effects"
          label="Sound effects"
          hint="World and interface sounds."
          volume={settings.effectsVolume}
          muted={settings.effectsMuted}
          onVolume={(effectsVolume) => settingsStore.set({ effectsVolume })}
          onMuted={(effectsMuted) => settingsStore.set({ effectsMuted })}
        />

        <h3 className="settings__section">Interface</h3>

        <div className="settings__row">
          <div className="settings__meta">
            <span className="settings__label" id="setting-reduced-motion">
              Reduced motion
            </span>
            <span className="settings__hint">Calms ambient animation and light pulses.</span>
          </div>
          <button
            role="switch"
            aria-checked={settings.reducedMotion}
            aria-labelledby="setting-reduced-motion"
            className={`toggle ${settings.reducedMotion ? 'toggle--on' : ''}`}
            onClick={() => settingsStore.set({ reducedMotion: !settings.reducedMotion })}
            data-testid="setting-reduced-motion"
          >
            <span className="toggle__thumb" aria-hidden />
          </button>
        </div>

        <div className="settings__row">
          <div className="settings__meta">
            <span className="settings__label" id="setting-player-names">
              Player names
            </span>
            <span className="settings__hint">Show other players&apos; names above them.</span>
          </div>
          <button
            role="switch"
            aria-checked={settings.showPlayerNames}
            aria-labelledby="setting-player-names"
            className={`toggle ${settings.showPlayerNames ? 'toggle--on' : ''}`}
            onClick={() => settingsStore.set({ showPlayerNames: !settings.showPlayerNames })}
            data-testid="setting-player-names"
          >
            <span className="toggle__thumb" aria-hidden />
          </button>
        </div>

        <div className="settings__row">
          <div className="settings__meta">
            <span className="settings__label" id="setting-touch-controls">
              Touch controls
            </span>
            <span className="settings__hint">Auto shows them only on touch screens.</span>
          </div>
          <div className="segmented" role="group" aria-labelledby="setting-touch-controls">
            {touchControlModes.map((mode) => (
              <button
                key={mode}
                className={`segmented__option ${settings.touchControls === mode ? 'segmented__option--active' : ''}`}
                aria-pressed={settings.touchControls === mode}
                onClick={() => settingsStore.set({ touchControls: mode })}
                data-testid={`setting-touch-${mode}`}
              >
                {TOUCH_LABELS[mode]}
              </button>
            ))}
          </div>
        </div>

        <div className="settings__row">
          <div className="settings__meta">
            <span className="settings__label" id="setting-ui-scale">
              Interface scale
            </span>
            <span className="settings__hint">Size of HUD text and panels.</span>
          </div>
          <div className="segmented" role="group" aria-labelledby="setting-ui-scale">
            {interfaceScales.map((scale) => (
              <button
                key={scale}
                className={`segmented__option ${settings.interfaceScale === scale ? 'segmented__option--active' : ''}`}
                aria-pressed={settings.interfaceScale === scale}
                onClick={() => settingsStore.set({ interfaceScale: scale as InterfaceScale })}
                data-testid={`setting-scale-${scale}`}
              >
                {scale}%
              </button>
            ))}
          </div>
        </div>

        <p className="settings__note">
          Phase 1 plays original development audio; produced music will replace it in a later update
          without changing these controls.
        </p>
      </div>
    </Modal>
  );
}
