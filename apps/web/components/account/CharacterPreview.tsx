'use client';

/**
 * Live human-character preview. Paints the exact same procedural
 * spritesheet the game renders (via @pokentara/world-art), so what the
 * player approves here is what walks around Dawnroot Crossing. The
 * preview can be turned to inspect every facing.
 */
import { useEffect, useRef, useState } from 'react';
import type { CharacterAppearance } from '@pokentara/account-core';
import { DIRECTION_ROWS, FRAME_H, FRAME_W, paintAppearanceSheet } from '@pokentara/world-art';

const SCALE = 7;
/** Forward-turn facing order: N → NE → E → SE → S → SW → W → NW → N. */
const TURN_ORDER = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
/** Start facing south (index into TURN_ORDER), the classic creator pose. */
const INITIAL_FACING_INDEX = TURN_ORDER.indexOf('s');

export function CharacterPreview({ appearance }: { appearance: CharacterAppearance }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Facing is component state, independent of the appearance prop, so
  // appearance changes never reset the selected direction.
  const [facingIndex, setFacingIndex] = useState(INITIAL_FACING_INDEX);
  const facing = TURN_ORDER[facingIndex % TURN_ORDER.length] ?? 's';

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const sheet = paintAppearanceSheet(appearance);
    const row = DIRECTION_ROWS.indexOf(facing);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Idle frame 0 of the selected facing.
    ctx.drawImage(
      sheet.canvas,
      0,
      row * FRAME_H,
      FRAME_W,
      FRAME_H,
      0,
      0,
      FRAME_W * SCALE,
      FRAME_H * SCALE,
    );
  }, [appearance, facing]);

  return (
    <div className="character-preview" data-testid="character-preview" data-facing={facing}>
      <div className="character-preview__stage">
        <canvas
          ref={canvasRef}
          width={FRAME_W * SCALE}
          height={FRAME_H * SCALE}
          className="character-preview__canvas"
          data-testid="character-preview-canvas"
          role="img"
          aria-label="Live preview of your character"
        />
      </div>
      <div className="character-preview__turns">
        <button
          type="button"
          className="character-preview__turn"
          aria-label="Turn character left"
          onClick={() =>
            setFacingIndex((index) => (index + TURN_ORDER.length - 1) % TURN_ORDER.length)
          }
        >
          ⟲
        </button>
        <span className="character-preview__facing" aria-hidden>
          facing {facing.toUpperCase()}
        </span>
        <button
          type="button"
          className="character-preview__turn"
          aria-label="Turn character right"
          onClick={() => setFacingIndex((index) => (index + 1) % TURN_ORDER.length)}
        >
          ⟳
        </button>
      </div>
    </div>
  );
}
