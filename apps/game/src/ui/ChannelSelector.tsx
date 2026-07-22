/**
 * Real world-channel selector (Phase 3). Every channel and population
 * shown is live server state — no invented channels, no fake counts. Full
 * channels are disabled, the current channel is marked, and the server
 * enforces the switch cooldown (the client only mirrors it).
 */
import { useEffect, useRef, useState } from 'react';
import { multiplayerStore, totalOnlineCount, uiStore } from '../game/bridge';
import { realtimeClient } from '../net/client';
import { useStoreState } from './hooks';

export function ChannelSelector() {
  const mp = useStoreState(multiplayerStore);
  const ui = useStoreState(uiStore);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Tick the server-enforced cooldown down while the panel shows it.
  const cooldownActive = open && mp.switchCooldownUntil > now;
  useEffect(() => {
    if (!cooldownActive) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [cooldownActive]);

  if (!mp.enabled || mp.channelId === 0) return null;

  const current = mp.channels.find((channel) => channel.id === mp.channelId);
  const online = totalOnlineCount(mp.channels);
  const cooldownSeconds = Math.max(0, Math.ceil((mp.switchCooldownUntil - now) / 1000));
  const switchBlocked =
    mp.status !== 'synchronized' || mp.switching || ui.transitionActive || cooldownSeconds > 0;

  return (
    <div className="channel-selector" ref={rootRef}>
      <button
        className="channel-selector__button pk-panel"
        onClick={() => {
          setNow(Date.now());
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Channel ${mp.channelId}, ${current?.population ?? 0} of ${current?.capacity ?? 0} players. ${online} online.`}
        data-testid="channel-button"
      >
        Ch {mp.channelId} · {current?.population ?? 0}/{current?.capacity ?? 0}
      </button>

      {open ? (
        <div
          className="channel-selector__panel pk-panel"
          role="listbox"
          data-testid="channel-panel"
        >
          <p className="channel-selector__meta" data-testid="online-count">
            {online} {online === 1 ? 'player' : 'players'} online
          </p>
          {mp.channels.map((channel) => {
            const isCurrent = channel.id === mp.channelId;
            const isFull = channel.population >= channel.capacity;
            return (
              <button
                key={channel.id}
                role="option"
                aria-selected={isCurrent}
                className={`channel-selector__option ${isCurrent ? 'channel-selector__option--current' : ''}`}
                disabled={isCurrent || isFull || switchBlocked}
                onClick={() => {
                  realtimeClient.requestChannelSwitch(channel.id);
                  setOpen(false);
                }}
                data-testid={`channel-option-${channel.id}`}
              >
                <span>Channel {channel.id}</span>
                <span className="channel-selector__population">
                  {channel.population}/{channel.capacity}
                  {isCurrent ? ' · here' : isFull ? ' · full' : ''}
                </span>
              </button>
            );
          })}
          {cooldownSeconds > 0 ? (
            <p className="channel-selector__meta" data-testid="channel-cooldown">
              You can switch again in {cooldownSeconds}s.
            </p>
          ) : null}
          {mp.lastSwitchError ? (
            <p className="channel-selector__meta channel-selector__meta--error">
              {mp.lastSwitchError === 'full'
                ? 'That channel is full.'
                : mp.lastSwitchError === 'cooldown'
                  ? 'Please wait before switching again.'
                  : 'Could not switch channels.'}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
