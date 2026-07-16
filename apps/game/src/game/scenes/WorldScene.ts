/**
 * WorldScene: renders any registered map (Dawnroot Crossing outdoors,
 * Dawnroot Lodge interior, and future areas) from its MapContent — baked
 * ground, y-sorted props, NPCs and the player; runs deterministic
 * movement/collision from @pokentara/game-core; publishes HUD state through
 * the bridge stores. Map changes restart this scene with new scene data via
 * the transition controller.
 */
import Phaser from 'phaser';
import { gameConfig } from '@pokentara/config';
import type { Direction8, Interactable, Rect } from '@pokentara/game-core';
import {
  animationTimeScale,
  canActivate,
  computeCameraBounds,
  computeIntegerZoom,
  isTypingTarget,
  mergeMovementInput,
  moveWithCollision,
  movementVectorFromKeys,
  octantFromVector,
  resolveDirection,
  resolveRunState,
  resolveSpawn,
  selectBestInteractable,
  shouldProcessGameInput,
  speedForMode,
  vecLength,
} from '@pokentara/game-core';
import {
  gameEvents,
  inputStore,
  openDialogue,
  settingsStore,
  uiStore,
  worldStore,
} from '../bridge';
import { getAudioDebugState, playEffect } from '../../audio/audioManager';
import { getTransitionPhase, notifyMapReady, requestTransition } from '../transitions';
import type { MapContent, PropKind } from '@pokentara/world-art';
import {
  GLOWING_PROP_KINDS,
  allColliders,
  dawnrootCrossing,
  getMapById,
  worldHeightPx,
  worldWidthPx,
} from '@pokentara/world-art';

const PROP_TEXTURES: Record<PropKind, string> = {
  building: 'building',
  fountain: 'fountain-0',
  tree: 'tree',
  bush: 'bush',
  lamp: 'lamp',
  barrel: 'barrel',
  crate: 'crate',
  'notice-board': 'notice-board',
  bed: 'bed',
  table: 'table',
  shelf: 'shelf',
  plant: 'plant',
  lantern: 'lantern',
  stool: 'stool',
};

/** Vertical offset of a glow sprite above a light-source prop's base. */
const GLOW_OFFSET: Partial<Record<PropKind, number>> = {
  lamp: 20,
  lantern: 16,
};

/** Player body: a small box at the feet, for natural overlap with props. */
const BODY_W = 10;
const BODY_H = 6;

interface WorldSceneData {
  mapId?: string;
  spawnId?: string;
}

function isTypingActive(): boolean {
  const el = document.activeElement;
  return isTypingTarget(el?.tagName, el instanceof HTMLElement && el.isContentEditable);
}

export class WorldScene extends Phaser.Scene {
  private map: MapContent = dawnrootCrossing;
  private player!: Phaser.GameObjects.Sprite;
  private playerShadow!: Phaser.GameObjects.Image;
  private npcSprites = new Map<string, { sprite: Phaser.GameObjects.Sprite; prefix: string }>();
  private colliders: Rect[] = [];
  private worldBounds: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private facing: Direction8 = 's';
  private moving = false;
  private running = false;
  private interactables: Interactable[] = [];
  private lastInteractionMs: number | null = null;
  private glowTweens: Phaser.Tweens.Tween[] = [];
  private sparkles: Phaser.GameObjects.Sprite[] = [];
  private cleanupFns: Array<() => void> = [];

  constructor() {
    super('world');
  }

  create(data: WorldSceneData = {}): void {
    // The scene instance is reused across restarts: reset per-map state.
    this.npcSprites = new Map();
    this.glowTweens = [];
    this.sparkles = [];
    this.cleanupFns = [];
    this.lastInteractionMs = null;

    const previous = worldStore.get();
    const map = getMapById(data.mapId ?? previous.mapId) ?? dawnrootCrossing;
    this.map = map;
    const worldW = worldWidthPx(map);
    const worldH = worldHeightPx(map);
    this.worldBounds = { x: 0, y: 0, w: worldW, h: worldH };
    this.colliders = allColliders(map);
    this.interactables = map.interactables.map((i) => ({ ...i }));

    // Ground: one baked texture per map, one draw call.
    this.add.image(0, 0, `ground-${map.id}`).setOrigin(0, 0).setDepth(0);

    // Props, y-sorted by their base line.
    for (const prop of map.props) {
      if (prop.kind === 'fountain') {
        const fountain = this.add.sprite(prop.x, prop.y, 'fountain-0');
        fountain.setOrigin(0.5, 1).setDepth(prop.y);
        fountain.play('fountain-flow');
        continue;
      }
      const image = this.add.image(prop.x, prop.y, PROP_TEXTURES[prop.kind]);
      image.setOrigin(0.5, 1).setDepth(prop.y);
      if (GLOWING_PROP_KINDS.has(prop.kind)) {
        const glow = this.add.image(prop.x, prop.y - (GLOW_OFFSET[prop.kind] ?? 18), 'lamp-glow');
        glow
          .setDepth(prop.y + 1)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.45);
        const tween = this.tweens.add({
          targets: glow,
          alpha: { from: 0.3, to: 0.6 },
          duration: 1600,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
        this.glowTweens.push(tween);
      }
    }

    // Pond sparkles (outdoor maps only).
    map.pond?.sparkles.forEach((point, i) => {
      const sparkle = this.add.sprite(point.x, point.y, 'sparkle-0');
      sparkle.setDepth(1).setAlpha(0.9);
      sparkle.anims.playAfterDelay('pond-sparkle', i * 380);
      this.sparkles.push(sparkle);
    });

    // NPCs, each with its registered character sheet.
    for (const npc of map.npcs) {
      this.add.image(npc.x, npc.y - 1, 'shadow').setDepth(npc.y - 1);
      const sprite = this.add.sprite(npc.x, npc.y, `${npc.sprite}-sheet`, 'idle-s-0');
      sprite.setOrigin(0.5, 1).setDepth(npc.y);
      sprite.play(`${npc.sprite}-idle-s`);
      this.npcSprites.set(npc.id, { sprite, prefix: npc.sprite });
    }

    // Player at the named spawn marker (transition destination) or default.
    const spawn = resolveSpawn(map.spawns, data.spawnId, map.spawn);
    this.facing = spawn.facing;
    this.playerShadow = this.add.image(spawn.x, spawn.y - 1, 'shadow');
    this.player = this.add.sprite(spawn.x, spawn.y, 'player-sheet', 'idle-s-0');
    this.player.setOrigin(0.5, 1);
    this.player.play(`player-idle-${this.facing}`);

    // Camera: bounds (centered for maps smaller than the view), integer
    // zoom, gentle follow with a dead zone.
    const cam = this.cameras.main;
    cam.startFollow(this.player, true, gameConfig.camera.lerp, gameConfig.camera.lerp);
    cam.setDeadzone(gameConfig.camera.deadzone.width, gameConfig.camera.deadzone.height);
    this.applyZoom(this.scale.width, this.scale.height);
    const onResize = (size: Phaser.Structs.Size) => this.applyZoom(size.width, size.height);
    this.scale.on('resize', onResize);
    this.cleanupFns.push(() => this.scale.off('resize', onResize));

    // Interaction command from the E key / mobile action button.
    this.cleanupFns.push(gameEvents.onInteract(() => this.tryInteract()));

    // Reduced motion: pause decorative tweens/animations.
    const applyMotion = (reduced: boolean) => {
      for (const tween of this.glowTweens) {
        if (reduced) tween.pause();
        else tween.resume();
      }
      for (const sparkle of this.sparkles) {
        sparkle.setVisible(!reduced);
      }
    };
    applyMotion(uiStore.get().reducedMotion);
    this.cleanupFns.push(uiStore.subscribe((state) => applyMotion(state.reducedMotion)));

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const fn of this.cleanupFns) fn();
      this.cleanupFns = [];
    });

    worldStore.set({
      ready: true,
      mapId: map.id,
      previousMapId:
        previous.mapId && previous.mapId !== map.id ? previous.mapId : previous.previousMapId,
      areaName: map.name,
      playerX: Math.round(spawn.x),
      playerY: Math.round(spawn.y),
      direction: this.facing,
      moving: false,
      targetId: null,
      targetLabel: '',
      targetType: '',
    });

    // Completes the fade cycle when this build was part of a transition.
    notifyMapReady();

    if (import.meta.env.DEV) {
      this.installDebugHook();
    }
  }

  override update(_time: number, deltaMs: number): void {
    const ui = uiStore.get();
    const allow = shouldProcessGameInput({
      typing: isTypingActive(),
      // A running map transition blocks local gameplay input exactly like
      // an open menu does — the world itself keeps animating.
      gameplayBlocked: ui.gameplayBlocked || ui.transitionActive,
      windowFocused: inputStore.get().windowFocused,
    });

    const input = inputStore.get();
    const keyboard = movementVectorFromKeys(input);
    const joystick = { x: input.joyX, y: input.joyY };
    const merged = allow
      ? mergeMovementInput(keyboard, joystick, gameConfig.movement.joystickDeadzone)
      : { x: 0, y: 0 };
    const magnitude = vecLength(merged);
    const moving = magnitude > 0.001;

    // Walk vs run: Shift on keyboard, magnitude hysteresis on the joystick.
    this.running =
      moving &&
      resolveRunState({
        keyboardVector: allow ? keyboard : { x: 0, y: 0 },
        runKeyHeld: allow && input.runHeld,
        joystickMagnitude: vecLength(joystick),
        wasRunning: this.running,
        enterThreshold: gameConfig.movement.mobileRunEnterThreshold,
        exitThreshold: gameConfig.movement.mobileRunExitThreshold,
        deadzone: gameConfig.movement.joystickDeadzone,
      });

    if (moving) {
      const dt = deltaMs / 1000;
      const speed = speedForMode(this.running, gameConfig.movement);
      // Running always moves at full run speed along the input direction;
      // walking keeps the analog joystick scaling (merged magnitude ≤ 1).
      const dirX = this.running ? merged.x / magnitude : merged.x;
      const dirY = this.running ? merged.y / magnitude : merged.y;
      const delta = { x: dirX * speed * dt, y: dirY * speed * dt };
      const body: Rect = {
        x: this.player.x - BODY_W / 2,
        y: this.player.y - BODY_H,
        w: BODY_W,
        h: BODY_H,
      };
      const next = moveWithCollision(body, delta, this.colliders, this.worldBounds);
      this.player.setPosition(next.x + BODY_W / 2, next.y + BODY_H);
      this.facing = resolveDirection(
        merged,
        this.facing,
        gameConfig.movement.directionHysteresisDeg,
      );
    }

    // Animation state: never slide on a static frame, never flicker. Walk and
    // run share the same walk-cycle key — only the time scale changes, so a
    // Shift press or release never restarts the animation.
    const animKey = moving ? `player-walk-${this.facing}` : `player-idle-${this.facing}`;
    if (this.player.anims.currentAnim?.key !== animKey) {
      this.player.play(animKey);
    }
    this.player.anims.timeScale = moving
      ? animationTimeScale(
          this.running,
          magnitude,
          gameConfig.movement.walkAnimationRate,
          gameConfig.movement.runAnimationRate,
        )
      : 1;
    this.moving = moving;

    // Depth sort and shadow tracking.
    this.player.setDepth(this.player.y);
    this.playerShadow.setPosition(this.player.x, this.player.y - 1);
    this.playerShadow.setDepth(this.player.y - 0.5);

    // Interaction targeting.
    const feet = { x: this.player.x, y: this.player.y };
    const target = selectBestInteractable(feet, this.facing, this.interactables);
    const current = worldStore.get();
    if ((target?.id ?? null) !== current.targetId) {
      worldStore.set({
        targetId: target?.id ?? null,
        targetLabel: target?.promptLabel ?? '',
        targetType: target?.type ?? '',
      });
    }

    // Low-frequency world state for the HUD/debug (only on whole-pixel change).
    const rx = Math.round(this.player.x);
    const ry = Math.round(this.player.y);
    if (
      rx !== current.playerX ||
      ry !== current.playerY ||
      this.facing !== current.direction ||
      moving !== current.moving
    ) {
      worldStore.set({ playerX: rx, playerY: ry, direction: this.facing, moving });
    }
  }

  private applyZoom(viewW: number, viewH: number): void {
    const zoom = computeIntegerZoom(
      viewW,
      viewH,
      this.worldBounds.w,
      this.worldBounds.h,
      gameConfig.camera.minZoom,
      gameConfig.camera.maxZoom,
    );
    const cam = this.cameras.main;
    cam.setZoom(zoom);
    // Small interiors center inside the view instead of pinning top-left.
    const bounds = computeCameraBounds(viewW, viewH, zoom, this.worldBounds.w, this.worldBounds.h);
    cam.setBounds(bounds.x, bounds.y, bounds.w, bounds.h);
  }

  private tryInteract(): void {
    const ui = uiStore.get();
    if (ui.gameplayBlocked || ui.transitionActive) return;
    const now = this.time.now;
    if (!canActivate(this.lastInteractionMs, now, gameConfig.interaction.activationCooldownMs)) {
      return;
    }
    const feet = { x: this.player.x, y: this.player.y };
    const target = selectBestInteractable(feet, this.facing, this.interactables);
    if (!target) return;
    this.lastInteractionMs = now;

    const content = this.map.interactables.find((i) => i.id === target.id);
    if (!content) return;

    if (content.effect.kind === 'transition') {
      // Doors: hand over to the transition controller (it re-validates and
      // rejects duplicates; the door sound is played there).
      requestTransition(content.effect.transitionId);
      return;
    }

    playEffect('confirm');

    // NPCs turn to face the player before speaking.
    const npc = this.npcSprites.get(target.id);
    if (npc) {
      const toPlayer = { x: this.player.x - npc.sprite.x, y: this.player.y - npc.sprite.y };
      const dir = vecLength(toPlayer) > 0.5 ? octantFromVector(toPlayer) : 's';
      const key = `${npc.prefix}-idle-${dir}`;
      if (npc.sprite.anims.currentAnim?.key !== key) npc.sprite.play(key);
    }

    openDialogue({
      kind: content.effect.kind,
      speaker: content.effect.speaker,
      lines: content.effect.lines,
    });
  }

  private teleportPlayer(x: number, y: number): void {
    this.player.setPosition(x, y);
  }

  private installDebugHook(): void {
    // Dev/test-only introspection for Playwright. Stripped from production
    // builds by the import.meta.env.DEV guard around the call site.
    const hook = {
      isReady: () => worldStore.get().ready,
      getPlayer: () => ({
        x: this.player.x,
        y: this.player.y,
        direction: this.facing,
        moving: this.moving,
        running: this.running,
      }),
      getTargetId: () => worldStore.get().targetId,
      setPlayerPosition: (x: number, y: number) => this.teleportPlayer(x, y),
      /** Direct input injection for deterministic movement-lock tests. */
      setMovementInput: (partial: Partial<ReturnType<typeof inputStore.get>>) =>
        inputStore.set(partial),
      getSettings: () => ({ ...settingsStore.get() }),
      getZoom: () => this.cameras.main.zoom,
      getMapId: () => worldStore.get().mapId,
      getPreviousMapId: () => worldStore.get().previousMapId,
      getAreaName: () => worldStore.get().areaName,
      getTransitionPhase: () => getTransitionPhase(),
      isScenePaused: () => this.scene.isPaused(),
      getWorldTime: () => this.time.now,
      getAudioState: () => getAudioDebugState(),
      getChannelCapacity: () => gameConfig.multiplayer.defaultChannelCapacity,
    };
    (window as unknown as Record<string, unknown>).__pokentara = hook;
  }
}
