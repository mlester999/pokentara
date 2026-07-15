'use client';

/**
 * Full-viewport hero background: the original Dawnroot Crossing painted with
 * the shared @pokentara/world-art painters onto a single canvas. This is a
 * presentation-only renderer — no Phaser, no input, no collision, no HUD.
 *
 * Static world layers (ground + y-sorted props + the warden) are composed
 * once into an offscreen canvas; a low-frequency ticker then redraws only
 * the ambient details on top: fountain water, pond sparkles and lamp glow.
 * Reduced-motion preference renders a single static frame with no ticker.
 */
import { useEffect, useRef } from 'react';
import {
  FRAME_H,
  FRAME_W,
  dawnrootCrossing,
  paintBarrel,
  paintBuilding,
  paintBush,
  paintCharacterSheet,
  paintCrate,
  paintFountainFrames,
  paintGlow,
  paintGround,
  paintLamp,
  paintNoticeBoard,
  paintShadow,
  paintSparkleFrames,
  paintTree,
  wardenPalette,
  worldHeightPx,
  worldWidthPx,
} from '@pokentara/world-art';

/**
 * Composition anchor: the fountain plaza sits centered horizontally and in
 * the lower third of the viewport, so the animated fountain and the warden
 * stay visible below the hero identity instead of hiding behind it.
 */
const FOCUS = { x: 392, y: 352 };
const ANCHOR = { x: 0.5, y: 0.76 };
/** Ambient redraw cadence — 6 steps per second is plenty for pixel art. */
const TICK_MS = 166;

interface SceneAssets {
  staticScene: HTMLCanvasElement;
  fountainFrames: HTMLCanvasElement[];
  sparkleFrames: HTMLCanvasElement[];
  glow: HTMLCanvasElement;
  worldW: number;
  worldH: number;
}

function composeStaticScene(): SceneAssets {
  const map = dawnrootCrossing;
  const worldW = worldWidthPx(map);
  const worldH = worldHeightPx(map);

  const scene = document.createElement('canvas');
  scene.width = worldW;
  scene.height = worldH;
  const ctx = scene.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;

  ctx.drawImage(paintGround(map), 0, 0);

  const textures: Record<string, HTMLCanvasElement> = {
    building: paintBuilding(),
    tree: paintTree(),
    bush: paintBush(),
    lamp: paintLamp(),
    barrel: paintBarrel(),
    crate: paintCrate(),
    'notice-board': paintNoticeBoard(),
  };
  const shadow = paintShadow();
  const wardenSheet = paintCharacterSheet(wardenPalette, 'warden').canvas;

  // The fountain is excluded here and drawn animated each tick. Nothing in
  // the plaza overlaps its footprint, so drawing it above the static layer
  // preserves correct occlusion.
  type Drawable = { y: number; draw: () => void };
  const drawables: Drawable[] = [];
  for (const prop of map.props) {
    if (prop.kind === 'fountain') continue;
    const texture = textures[prop.kind];
    if (!texture) continue;
    drawables.push({
      y: prop.y,
      draw: () =>
        ctx.drawImage(texture, Math.round(prop.x - texture.width / 2), prop.y - texture.height),
    });
  }
  for (const npc of map.npcs) {
    drawables.push({
      y: npc.y,
      draw: () => {
        ctx.drawImage(shadow, Math.round(npc.x - shadow.width / 2), npc.y - 1 - shadow.height / 2);
        // Idle-south frame 0 sits at column 0, row 0 of the sheet.
        ctx.drawImage(
          wardenSheet,
          0,
          0,
          FRAME_W,
          FRAME_H,
          Math.round(npc.x - FRAME_W / 2),
          npc.y - FRAME_H,
          FRAME_W,
          FRAME_H,
        );
      },
    });
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const drawable of drawables) drawable.draw();

  return {
    staticScene: scene,
    fountainFrames: paintFountainFrames(),
    sparkleFrames: paintSparkleFrames(),
    glow: paintGlow(),
    worldW,
    worldH,
  };
}

export function HeroScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const assets = composeStaticScene();
    const map = dawnrootCrossing;
    const lamps = map.props.filter((prop) => prop.kind === 'lamp');
    const fountain = map.props.find((prop) => prop.kind === 'fountain');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    let tick = 0;
    let rafId = 0;
    let lastTickAt = 0;
    let disposed = false;

    const render = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW === 0 || cssH === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const backingW = Math.round(cssW * dpr);
      const backingH = Math.round(cssH * dpr);
      if (canvas.width !== backingW || canvas.height !== backingH) {
        canvas.width = backingW;
        canvas.height = backingH;
      }

      // Integer zoom that covers the viewport keeps the pixel art crisp.
      const zoom = Math.max(
        1,
        Math.ceil(Math.max(backingW / assets.worldW, backingH / assets.worldH)),
      );
      const maxOriginX = assets.worldW * zoom - backingW;
      const maxOriginY = assets.worldH * zoom - backingH;
      const originX = Math.round(
        Math.min(Math.max(FOCUS.x * zoom - backingW * ANCHOR.x, 0), Math.max(maxOriginX, 0)),
      );
      const originY = Math.round(
        Math.min(Math.max(FOCUS.y * zoom - backingH * ANCHOR.y, 0), Math.max(maxOriginY, 0)),
      );

      ctx.setTransform(zoom, 0, 0, zoom, -originX, -originY);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(assets.staticScene, 0, 0);

      if (fountain) {
        const frame = assets.fountainFrames[tick % assets.fountainFrames.length]!;
        ctx.drawImage(frame, Math.round(fountain.x - frame.width / 2), fountain.y - frame.height);
      }

      map.pond?.sparkles.forEach((point, i) => {
        const frame = assets.sparkleFrames[(tick + i) % assets.sparkleFrames.length]!;
        ctx.drawImage(
          frame,
          Math.round(point.x - frame.width / 2),
          Math.round(point.y - frame.height / 2),
        );
      });

      const pulse = 0.32 + 0.22 * Math.sin(tick * 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pulse;
      for (const lamp of lamps) {
        ctx.drawImage(
          assets.glow,
          Math.round(lamp.x - assets.glow.width / 2),
          Math.round(lamp.y - 20 - assets.glow.height / 2),
        );
      }
      ctx.restore();
    };

    const loop = (time: number) => {
      if (disposed) return;
      if (time - lastTickAt >= TICK_MS) {
        lastTickAt = time;
        tick += 1;
        if (!document.hidden) render();
      }
      rafId = window.requestAnimationFrame(loop);
    };

    const startOrStop = () => {
      window.cancelAnimationFrame(rafId);
      render();
      if (!reducedMotion.matches) rafId = window.requestAnimationFrame(loop);
    };

    startOrStop();
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    reducedMotion.addEventListener('change', startOrStop);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      reducedMotion.removeEventListener('change', startOrStop);
    };
  }, []);

  return <canvas ref={canvasRef} className="hero-scene" aria-hidden data-testid="hero-scene" />;
}
