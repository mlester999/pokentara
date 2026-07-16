/**
 * BootScene: generates every procedural texture and animation once, then
 * hands off to the world. No network asset loading exists in Phase 1 —
 * all art is original, painted into canvases at boot (see @pokentara/world-art).
 */
import Phaser from 'phaser';
import { gameConfig } from '@pokentara/config';
import type { CharacterPalette, CharacterVariant, PaintedSheet } from '@pokentara/world-art';
import {
  DIRECTION_ROWS,
  FRAME_H,
  FRAME_W,
  keeperPalette,
  paintAppearanceSheet,
  paintBarrel,
  paintBed,
  paintBuilding,
  paintBush,
  paintCharacterSheet,
  paintCrate,
  paintFountainFrames,
  paintGlow,
  paintGround,
  paintLamp,
  paintLantern,
  paintNoticeBoard,
  paintPlant,
  paintShadow,
  paintShelf,
  paintSparkleFrames,
  paintStool,
  paintTable,
  paintTree,
  wardenPalette,
  worldMaps,
} from '@pokentara/world-art';
import { playerStore } from '../bridge';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    // One baked ground texture per registered map.
    for (const map of worldMaps) {
      this.textures.addCanvas(`ground-${map.id}`, paintGround(map));
    }

    // The player's sheet is painted from their saved appearance (Phase 2);
    // local mode uses the default appearance — the original Wanderer look.
    this.registerSheet('player', paintAppearanceSheet(playerStore.get().appearance));
    this.registerCharacter('npc-warden', wardenPalette, 'warden');
    this.registerCharacter('npc-keeper', keeperPalette, 'keeper');

    this.textures.addCanvas('tree', paintTree());
    this.textures.addCanvas('bush', paintBush());
    this.textures.addCanvas('building', paintBuilding());
    this.textures.addCanvas('lamp', paintLamp());
    this.textures.addCanvas('lamp-glow', paintGlow());
    this.textures.addCanvas('barrel', paintBarrel());
    this.textures.addCanvas('crate', paintCrate());
    this.textures.addCanvas('notice-board', paintNoticeBoard());
    this.textures.addCanvas('shadow', paintShadow());
    // Interior furnishings (Dawnroot Lodge).
    this.textures.addCanvas('bed', paintBed());
    this.textures.addCanvas('table', paintTable());
    this.textures.addCanvas('shelf', paintShelf());
    this.textures.addCanvas('plant', paintPlant());
    this.textures.addCanvas('lantern', paintLantern());
    this.textures.addCanvas('stool', paintStool());

    paintFountainFrames().forEach((canvas, i) => {
      this.textures.addCanvas(`fountain-${i}`, canvas);
    });
    this.anims.create({
      key: 'fountain-flow',
      frames: [0, 1, 2].map((i) => ({ key: `fountain-${i}`, frame: '__BASE' })),
      frameRate: 5,
      repeat: -1,
    });

    paintSparkleFrames().forEach((canvas, i) => {
      this.textures.addCanvas(`sparkle-${i}`, canvas);
    });
    this.anims.create({
      key: 'pond-sparkle',
      frames: [0, 1].map((i) => ({ key: `sparkle-${i}`, frame: '__BASE' })),
      frameRate: 2,
      repeat: -1,
    });

    this.scene.start('world');
  }

  private registerCharacter(
    prefix: string,
    palette: CharacterPalette,
    variant: CharacterVariant,
  ): void {
    this.registerSheet(prefix, paintCharacterSheet(palette, variant));
  }

  private registerSheet(prefix: string, sheet: PaintedSheet): void {
    const texture = this.textures.addCanvas(`${prefix}-sheet`, sheet.canvas);
    if (!texture) throw new Error(`Failed to register texture ${prefix}-sheet`);

    DIRECTION_ROWS.forEach((dir, row) => {
      const oy = row * FRAME_H;
      texture.add(`idle-${dir}-0`, 0, 0, oy, FRAME_W, FRAME_H);
      texture.add(`idle-${dir}-1`, 0, FRAME_W, oy, FRAME_W, FRAME_H);
      for (let f = 0; f < 4; f++) {
        texture.add(`walk-${dir}-${f}`, 0, FRAME_W * (2 + f), oy, FRAME_W, FRAME_H);
      }

      this.anims.create({
        key: `${prefix}-idle-${dir}`,
        frames: [
          { key: `${prefix}-sheet`, frame: `idle-${dir}-0` },
          { key: `${prefix}-sheet`, frame: `idle-${dir}-1` },
        ],
        frameRate: 1.4,
        repeat: -1,
      });
      this.anims.create({
        key: `${prefix}-walk-${dir}`,
        // Base playback is the run rate; walking slows it via anims.timeScale
        // so walk↔run transitions never restart the cycle.
        frames: [0, 1, 2, 3].map((f) => ({ key: `${prefix}-sheet`, frame: `walk-${dir}-${f}` })),
        frameRate: gameConfig.movement.runAnimationRate,
        repeat: -1,
      });
    });
  }
}
