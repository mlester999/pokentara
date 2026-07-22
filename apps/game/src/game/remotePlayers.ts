/**
 * Remote player rendering: interpolated avatars for every other player on
 * the local player's map and channel, painted from their real saved
 * appearance, with username nameplates (text-only — Phaser canvas text
 * never interprets HTML) and correct Y-depth sorting.
 *
 * Remote positions come exclusively from authoritative snapshots through
 * a RemoteInterpolationBuffer: avatars render a fixed delay in the past
 * and glide between server samples instead of teleporting; snapshot gaps
 * freeze rather than extrapolate; genuine teleports jump.
 */
import type Phaser from 'phaser';
import { gameConfig } from '@pokentara/config';
import type { CharacterAppearance } from '@pokentara/account-core';
import { paintAppearanceSheet } from '@pokentara/world-art';
import {
  INTERPOLATION_DELAY_MS,
  RemoteInterpolationBuffer,
  type RemotePlayerState,
} from '@pokentara/realtime-protocol';
import { registerCharacterSheet } from './sheets';

/** Nameplates fade out beyond this distance from the local player. */
const NAMEPLATE_VISIBLE_DISTANCE_PX = 220;
/** Remote players with no fresh sample for this long freeze in place. */
const STALE_SAMPLE_TIMEOUT_MS = 5000;

interface RemoteAvatar {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  buffer: RemoteInterpolationBuffer;
  sheetPrefix: string;
  username: string;
  lastFacing: string;
  lastMoving: boolean;
  lastRunning: boolean;
}

/** Deterministic texture prefix for one appearance combination. */
function appearanceSheetPrefix(appearance: CharacterAppearance): string {
  return [
    'remote',
    appearance.bodyVariant,
    appearance.skinTone,
    appearance.hairStyle,
    appearance.hairColor,
    appearance.outfitPalette,
    appearance.accentColor,
  ].join('_');
}

export class RemotePlayerManager {
  private avatars = new Map<string, RemoteAvatar>();
  private namesVisible = true;

  constructor(private readonly scene: Phaser.Scene) {}

  get count(): number {
    return this.avatars.size;
  }

  has(publicId: string): boolean {
    return this.avatars.has(publicId);
  }

  setNamesVisible(visible: boolean): void {
    this.namesVisible = visible;
  }

  /** Replace the whole roster (initial snapshot, channel switch, resync). */
  syncRoster(players: readonly RemotePlayerState[], nowMs: number): void {
    const keep = new Set(players.map((p) => p.publicId));
    for (const [publicId] of this.avatars) {
      if (!keep.has(publicId)) this.remove(publicId);
    }
    for (const player of players) this.upsert(player, nowMs);
  }

  upsert(player: RemotePlayerState, nowMs: number): void {
    const existing = this.avatars.get(player.publicId);
    if (existing) {
      existing.buffer.push({
        at: nowMs,
        x: player.x,
        y: player.y,
        facing: player.facing,
        moving: player.moving,
        running: player.running,
      });
      return;
    }

    const prefix = appearanceSheetPrefix(player.appearance);
    if (!this.scene.textures.exists(`${prefix}-sheet`)) {
      registerCharacterSheet(this.scene, prefix, paintAppearanceSheet(player.appearance));
    }

    const shadow = this.scene.add.image(player.x, player.y - 1, 'shadow');
    shadow.setDepth(player.y - 0.5);
    const sprite = this.scene.add.sprite(player.x, player.y, `${prefix}-sheet`, 'idle-s-0');
    sprite.setOrigin(0.5, 1).setDepth(player.y);
    sprite.play(`${prefix}-idle-${player.facing}`);
    const label = this.scene.add
      .text(player.x, player.y - 24, player.username, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#f4efe6',
        stroke: '#1c1a17',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(player.y)
      .setResolution(4);

    const buffer = new RemoteInterpolationBuffer();
    buffer.push({
      at: nowMs,
      x: player.x,
      y: player.y,
      facing: player.facing,
      moving: player.moving,
      running: player.running,
    });

    this.avatars.set(player.publicId, {
      sprite,
      shadow,
      label,
      buffer,
      sheetPrefix: prefix,
      username: player.username,
      lastFacing: player.facing,
      lastMoving: player.moving,
      lastRunning: player.running,
    });
  }

  pushSnapshot(players: readonly RemotePlayerState[], nowMs: number): void {
    const seen = new Set<string>();
    for (const player of players) {
      seen.add(player.publicId);
      this.upsert(player, nowMs);
    }
    // Snapshots are complete for the local map: anyone missing has left the
    // map/channel (their explicit leave event may have been lost).
    for (const [publicId] of this.avatars) {
      if (!seen.has(publicId)) this.remove(publicId);
    }
  }

  remove(publicId: string): void {
    const avatar = this.avatars.get(publicId);
    if (!avatar) return;
    avatar.sprite.destroy();
    avatar.shadow.destroy();
    avatar.label.destroy();
    this.avatars.delete(publicId);
  }

  /** Per-frame: sample buffers in the past, drive sprites and nameplates. */
  update(nowMs: number, localX: number, localY: number): void {
    const renderTime = nowMs - INTERPOLATION_DELAY_MS;
    for (const avatar of this.avatars.values()) {
      const sampled = avatar.buffer.sampleAt(renderTime);
      if (!sampled) continue;
      const stale = avatar.buffer.isStale(nowMs, STALE_SAMPLE_TIMEOUT_MS);
      const moving = stale ? false : sampled.moving;

      avatar.sprite.setPosition(sampled.x, sampled.y);
      avatar.sprite.setDepth(sampled.y);
      avatar.shadow.setPosition(sampled.x, sampled.y - 1);
      avatar.shadow.setDepth(sampled.y - 0.5);
      avatar.label.setPosition(sampled.x, sampled.y - 24);
      avatar.label.setDepth(sampled.y);

      const distance = Math.hypot(sampled.x - localX, sampled.y - localY);
      avatar.label.setVisible(this.namesVisible && distance <= NAMEPLATE_VISIBLE_DISTANCE_PX);

      const animKey = moving
        ? `${avatar.sheetPrefix}-walk-${sampled.facing}`
        : `${avatar.sheetPrefix}-idle-${sampled.facing}`;
      if (avatar.sprite.anims.currentAnim?.key !== animKey) {
        avatar.sprite.play(animKey);
      }
      avatar.sprite.anims.timeScale =
        moving && !sampled.running
          ? gameConfig.movement.walkAnimationRate / gameConfig.movement.runAnimationRate
          : 1;

      avatar.lastFacing = sampled.facing;
      avatar.lastMoving = moving;
      avatar.lastRunning = sampled.running;
    }
  }

  /** Test/debug introspection: current rendered remote-player states. */
  snapshot(): Array<{
    publicId: string;
    username: string;
    x: number;
    y: number;
    facing: string;
    moving: boolean;
    running: boolean;
    nameVisible: boolean;
  }> {
    const out = [];
    for (const [publicId, avatar] of this.avatars) {
      out.push({
        publicId,
        username: avatar.username,
        x: avatar.sprite.x,
        y: avatar.sprite.y,
        facing: avatar.lastFacing,
        moving: avatar.lastMoving,
        running: avatar.lastRunning,
        nameVisible: avatar.label.visible,
      });
    }
    return out;
  }

  destroy(): void {
    for (const publicId of [...this.avatars.keys()]) this.remove(publicId);
  }
}
