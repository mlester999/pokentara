/**
 * Virtual joystick: lower-left safe zone, pointer-captured drag with the
 * thumb clamped to the base radius, normalized analog output, full reset on
 * release/cancel/orientation change/focus loss.
 */
import { useEffect, useRef, useState } from 'react';
import { clampMagnitude } from '@pokentara/game-core';
import { inputStore } from '../game/bridge';

const RADIUS = 40;

export function VirtualJoystick() {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [thumb, setThumb] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const reset = () => {
    pointerId.current = null;
    setThumb({ x: 0, y: 0 });
    setActive(false);
    inputStore.set({ joyX: 0, joyY: 0 });
  };

  useEffect(() => {
    window.addEventListener('blur', reset);
    window.addEventListener('orientationchange', reset);
    window.addEventListener('resize', reset);
    return () => {
      window.removeEventListener('blur', reset);
      window.removeEventListener('orientationchange', reset);
      window.removeEventListener('resize', reset);
      inputStore.set({ joyX: 0, joyY: 0 });
    };
  }, []);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const raw = { x: (clientX - cx) / RADIUS, y: (clientY - cy) / RADIUS };
    const clamped = clampMagnitude(raw, 1);
    setThumb({ x: clamped.x * RADIUS, y: clamped.y * RADIUS });
    inputStore.set({ joyX: clamped.x, joyY: clamped.y });
  };

  return (
    <div
      ref={baseRef}
      className={`joystick ${active ? 'joystick--active' : ''}`}
      data-testid="virtual-joystick"
      onPointerDown={(event) => {
        if (pointerId.current !== null) return;
        pointerId.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        setActive(true);
        updateFromPointer(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (pointerId.current !== event.pointerId) return;
        updateFromPointer(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (pointerId.current === event.pointerId) reset();
      }}
      onPointerCancel={(event) => {
        if (pointerId.current === event.pointerId) reset();
      }}
      onLostPointerCapture={() => reset()}
    >
      <div
        className="joystick__thumb"
        style={{ transform: `translate(${thumb.x}px, ${thumb.y}px)` }}
        aria-hidden
      />
    </div>
  );
}
