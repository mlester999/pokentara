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
  multiplayerStore,
  openDialogue,
  settingsStore,
  uiStore,
  worldStore,
} from '../bridge';
import { getAudioDebugState, playEffect } from '../../audio/audioManager';
import {
  applyServerTransition,
  getTransitionPhase,
  notifyMapReady,
  requestTransition,
} from '../transitions';
import {
  LocalPredictor,
  type MovementIntent,
  type RemotePlayerState,
} from '@pokentara/realtime-protocol';
import { realtimeClient } from '../../net/client';
import { RemotePlayerManager } from '../remotePlayers';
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
  /** Authoritative spawn from the multiplayer server (overrides markers). */
  spawnOverride?: { x: number; y: number; facing: string };
}

/** How often movement intent is sampled and predicted (protocol contract). */
const INPUT_SEND_INTERVAL_MS = 50;

/** Quantize the merged movement vector to 8-way intent flags. */
function intentFromVector(vector: { x: number; y: number }, run: boolean): MovementIntent {
  const octant = octantFromVector(vector);
  return {
    up: octant.includes('n'),
    down: octant.includes('s'),
    left: octant.includes('w'),
    right: octant.includes('e'),
    run,
  };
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
  // ---- Phase 3 multiplayer (null in local Wanderer mode) ----
  private predictor: LocalPredictor | null = null;
  private remotePlayers: RemotePlayerManager | null = null;
  private inputAccumulatorMs = 0;
  private lastSentIntentActive = false;
  /** Visual offset decaying after reconciliation corrections. */
  private correctionOffset = { x: 0, y: 0 };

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

    // Player at the named spawn marker (transition destination) or default;
    // the multiplayer server's authoritative spawn overrides both.
    let spawn = resolveSpawn(map.spawns, data.spawnId, map.spawn);
    if (data.spawnOverride) {
      spawn = {
        id: 'server',
        x: data.spawnOverride.x,
        y: data.spawnOverride.y,
        facing: data.spawnOverride.facing as Direction8,
      };
    }
    this.facing = spawn.facing;
    this.playerShadow = this.add.image(spawn.x, spawn.y - 1, 'shadow');
    this.player = this.add.sprite(spawn.x, spawn.y, 'player-sheet', 'idle-s-0');
    this.player.setOrigin(0.5, 1);
    this.player.play(`player-idle-${this.facing}`);

    if (multiplayerStore.get().enabled) {
      this.setupMultiplayer(spawn);
    }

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

  /**
   * Attach this scene to the realtime session: local prediction against
   * the shared map collision, remote-player rendering, and the protocol
   * events that move authority to the server.
   */
  private setupMultiplayer(spawn: { x: number; y: number; facing: Direction8 }): void {
    const world = { colliders: this.colliders, bounds: this.worldBounds };
    this.predictor = new LocalPredictor(
      { x: spawn.x, y: spawn.y, facing: spawn.facing },
      world.colliders,
      world.bounds,
      {
        walkSpeed: gameConfig.movement.walkSpeed,
        runSpeed: gameConfig.movement.runSpeed,
        directionHysteresisDeg: gameConfig.movement.directionHysteresisDeg,
      },
      // Scene restarts happen MID-connection (map transitions): the input
      // sequence must continue, or the server drops everything as stale.
      realtimeClient.nextInputSeq,
    );
    this.remotePlayers = new RemotePlayerManager(this);
    this.inputAccumulatorMs = 0;
    this.lastSentIntentActive = false;
    this.correctionOffset = { x: 0, y: 0 };

    const applyNames = () =>
      this.remotePlayers?.setNamesVisible(settingsStore.get().showPlayerNames);
    applyNames();
    this.cleanupFns.push(settingsStore.subscribe(applyNames));

    const applySnapshot = (snapshot: {
      mapId: string;
      x: number;
      y: number;
      facing: Direction8;
      players: RemotePlayerState[];
    }): void => {
      if (snapshot.mapId !== this.map.id) {
        // The authoritative world lives on another map (boot ordering,
        // restored session): rebuild the scene there directly.
        this.scene.restart({
          mapId: snapshot.mapId,
          spawnOverride: { x: snapshot.x, y: snapshot.y, facing: snapshot.facing },
        });
        return;
      }
      this.player.setPosition(snapshot.x, snapshot.y);
      this.facing = snapshot.facing;
      this.correctionOffset = { x: 0, y: 0 };
      this.predictor?.reset({ x: snapshot.x, y: snapshot.y, facing: snapshot.facing }, world, true);
      this.remotePlayers?.syncRoster(snapshot.players, Date.now());
      realtimeClient.confirmReady();
    };

    // A snapshot that arrived before this scene existed (boot ordering).
    const pending = realtimeClient.takeInitialSnapshot();
    if (pending) applySnapshot(pending);

    this.cleanupFns.push(
      realtimeClient.on((message) => {
        switch (message.type) {
          case 'initial_snapshot':
            applySnapshot(message.data);
            break;
          case 'world_snapshot': {
            if (!this.predictor) break;
            const before = { x: this.player.x, y: this.player.y };
            const result = this.predictor.reconcile(
              {
                x: message.data.you.x,
                y: message.data.you.y,
                facing: message.data.you.facing,
              },
              message.data.you.lastProcessedSeq,
            );
            if (result.snapped) {
              this.correctionOffset = { x: 0, y: 0 };
            } else if (result.correctionDistance > 0.01) {
              // Keep rendering where we were; the offset decays smoothly.
              this.correctionOffset = {
                x: before.x - this.predictor.current.x,
                y: before.y - this.predictor.current.y,
              };
            }
            this.remotePlayers?.pushSnapshot(message.data.players, Date.now());
            break;
          }
          case 'player_joined':
            this.remotePlayers?.upsert(message.data.player, Date.now());
            break;
          case 'player_left':
            this.remotePlayers?.remove(message.data.publicId);
            break;
          case 'map_transition':
            applyServerTransition(
              message.data.mapId,
              { x: message.data.x, y: message.data.y, facing: message.data.facing },
              message.data.transitionId,
            );
            break;
          case 'map_transition_denied':
            // Authoritative refusal — nothing moves; the door simply
            // doesn't open. (Dev builds surface the reason in the console.)
            if (import.meta.env.DEV) {
              console.info('[pokentara] transition denied:', message.data.reason);
            }
            break;
        }
      }),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.remotePlayers?.destroy();
      this.remotePlayers = null;
      this.predictor = null;
    });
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

    if (this.predictor) {
      // ---- Multiplayer: predict locally, the server owns the truth. ----
      // Intent is sampled on the fixed protocol step so client prediction
      // and server simulation integrate the exact same movement.
      this.inputAccumulatorMs += deltaMs;
      const synchronized = multiplayerStore.get().status === 'synchronized';
      while (this.inputAccumulatorMs >= INPUT_SEND_INTERVAL_MS) {
        this.inputAccumulatorMs -= INPUT_SEND_INTERVAL_MS;
        if (!synchronized) continue;
        const intentActive = moving;
        if (!intentActive && !this.lastSentIntentActive) continue;
        const intent = intentActive
          ? intentFromVector(merged, this.running)
          : { up: false, down: false, left: false, right: false, run: false };
        const { seq } = this.predictor.applyLocalInput(intent);
        realtimeClient.sendInput(seq, intent);
        this.lastSentIntentActive = intentActive;
      }
      // Corrections decay instead of popping; large errors snapped already.
      const decay = Math.exp(-10 * (deltaMs / 1000));
      this.correctionOffset.x *= decay;
      this.correctionOffset.y *= decay;
      if (Math.hypot(this.correctionOffset.x, this.correctionOffset.y) < 0.05) {
        this.correctionOffset = { x: 0, y: 0 };
      }
      const predicted = this.predictor.current;
      this.player.setPosition(
        predicted.x + this.correctionOffset.x,
        predicted.y + this.correctionOffset.y,
      );
      this.facing = predicted.facing;
    } else if (moving) {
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

    // Remote players glide along their buffered authoritative samples.
    this.remotePlayers?.update(Date.now(), this.player.x, this.player.y);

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
      if (this.predictor) {
        // Multiplayer: the server owns transitions. It validates the door
        // and answers with map_transition (fade + restart) or a denial.
        realtimeClient.requestMapTransition(content.effect.transitionId);
        return;
      }
      // Local mode: hand over to the transition controller (it re-validates
      // and rejects duplicates; the door sound is played there).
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
      /** Multiplayer introspection for the multi-client test suite. */
      getMultiplayer: () => {
        const mp = multiplayerStore.get();
        return {
          enabled: mp.enabled,
          status: mp.status,
          channelId: mp.channelId,
          channels: mp.channels,
          publicId: mp.publicId,
          remoteCount: this.remotePlayers?.count ?? 0,
          remotePlayers: this.remotePlayers?.snapshot() ?? [],
          pendingInputs: this.predictor?.pendingCount ?? 0,
        };
      },
      /**
       * Sever the realtime socket (reconnect testing). Chromium's offline
       * emulation cannot cut an established WebSocket, so the multi-client
       * suite drops the connection here and lets the real reconnect path
       * (backoff, fresh ticket, grace resume) do the rest.
       */
      dropRealtimeConnection: () => realtimeClient.debugDropConnection(),
    };
    (window as unknown as Record<string, unknown>).__pokentara = hook;
  }
}
