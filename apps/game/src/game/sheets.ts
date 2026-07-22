/**
 * Character sprite-sheet registration shared by the boot scene (local
 * player, NPCs) and the remote-player manager (per-appearance sheets that
 * arrive at runtime as other players join).
 */
import type Phaser from 'phaser';
import { gameConfig } from '@pokentara/config';
import { DIRECTION_ROWS, FRAME_H, FRAME_W, type PaintedSheet } from '@pokentara/world-art';

export function registerCharacterSheet(
  scene: Phaser.Scene,
  prefix: string,
  sheet: PaintedSheet,
): void {
  const texture = scene.textures.addCanvas(`${prefix}-sheet`, sheet.canvas);
  if (!texture) throw new Error(`Failed to register texture ${prefix}-sheet`);

  DIRECTION_ROWS.forEach((dir, row) => {
    const oy = row * FRAME_H;
    texture.add(`idle-${dir}-0`, 0, 0, oy, FRAME_W, FRAME_H);
    texture.add(`idle-${dir}-1`, 0, FRAME_W, oy, FRAME_W, FRAME_H);
    for (let f = 0; f < 4; f++) {
      texture.add(`walk-${dir}-${f}`, 0, FRAME_W * (2 + f), oy, FRAME_W, FRAME_H);
    }

    scene.anims.create({
      key: `${prefix}-idle-${dir}`,
      frames: [
        { key: `${prefix}-sheet`, frame: `idle-${dir}-0` },
        { key: `${prefix}-sheet`, frame: `idle-${dir}-1` },
      ],
      frameRate: 1.4,
      repeat: -1,
    });
    scene.anims.create({
      key: `${prefix}-walk-${dir}`,
      // Base playback is the run rate; walking slows it via anims.timeScale
      // so walk↔run transitions never restart the cycle.
      frames: [0, 1, 2, 3].map((f) => ({ key: `${prefix}-sheet`, frame: `walk-${dir}-${f}` })),
      frameRate: gameConfig.movement.runAnimationRate,
      repeat: -1,
    });
  });
}
