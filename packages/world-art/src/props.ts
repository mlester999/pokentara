/**
 * Procedural painters for Dawnroot Crossing props. Every asset is original
 * project art generated at boot; all canvases use fillRect/scanline fills
 * only, so edges stay hard and pixel-perfect.
 */
import { fillEllipse, makeCanvas, mulberry32, px, worldPalette as P } from './palette';

export function paintTree(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(36, 44);
  // Trunk with root flare.
  px(ctx, 15, 30, 6, 12, P.wood.mid);
  px(ctx, 15, 30, 2, 12, P.wood.dark);
  px(ctx, 13, 40, 10, 3, P.wood.dark);
  px(ctx, 14, 42, 8, 1, P.wood.mid);
  // Canopy: layered foliage masses with a shaded rim and light dabs.
  fillEllipse(ctx, 18, 18, 16, 14, P.leaf.dark);
  fillEllipse(ctx, 18, 16, 14, 12, P.leaf.mid);
  fillEllipse(ctx, 14, 12, 8, 6, P.leaf.light);
  const rng = mulberry32(511);
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng();
    px(
      ctx,
      Math.round(18 + Math.cos(a) * 12 * r),
      Math.round(16 + Math.sin(a) * 10 * r),
      2,
      1,
      rng() < 0.5 ? P.leaf.light : P.leaf.dark,
    );
  }
  return canvas;
}

export function paintBush(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(20, 14);
  fillEllipse(ctx, 10, 9, 9, 5, P.leaf.dark);
  fillEllipse(ctx, 8, 7, 6, 4, P.leaf.mid);
  fillEllipse(ctx, 13, 7, 5, 3, P.leaf.mid);
  px(ctx, 6, 5, 2, 1, P.leaf.light);
  px(ctx, 12, 5, 2, 1, P.leaf.light);
  return canvas;
}

export function paintBuilding(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(96, 80);

  // Walls: warm plaster over a timber frame.
  px(ctx, 4, 38, 88, 38, P.plaster.base);
  px(ctx, 4, 38, 88, 3, P.plaster.shade); // shade under the eaves
  px(ctx, 4, 38, 4, 38, P.wood.dark); // corner posts
  px(ctx, 88, 38, 4, 38, P.wood.dark);
  px(ctx, 4, 52, 88, 2, P.wood.dark); // horizontal beam
  px(ctx, 24, 38, 2, 38, P.wood.mid); // interior studs
  px(ctx, 70, 38, 2, 38, P.wood.mid);

  // Windows with warm interior light and a cross mullion.
  for (const wx of [12, 74]) {
    px(ctx, wx - 1, 56, 14, 12, P.wood.dark);
    px(ctx, wx, 57, 12, 10, P.glow);
    px(ctx, wx + 5, 57, 1, 10, P.wood.dark);
    px(ctx, wx, 61, 12, 1, P.wood.dark);
    px(ctx, wx - 1, 68, 14, 2, P.wood.mid); // sill
  }

  // Door with frame, planks and a brass handle.
  px(ctx, 39, 54, 18, 22, P.wood.dark);
  px(ctx, 41, 56, 14, 20, P.wood.mid);
  px(ctx, 44, 56, 1, 20, P.wood.dark);
  px(ctx, 48, 56, 1, 20, P.wood.dark);
  px(ctx, 52, 56, 1, 20, P.wood.dark);
  px(ctx, 53, 65, 2, 2, P.brass);

  // Hanging lodge sign with the sprout emblem.
  px(ctx, 36, 42, 24, 10, P.wood.dark);
  px(ctx, 37, 43, 22, 8, P.wood.light);
  px(ctx, 47, 44, 2, 5, P.leaf.mid);
  px(ctx, 45, 44, 2, 2, P.leaf.light);
  px(ctx, 49, 45, 2, 2, P.leaf.mid);

  // Roof: slate courses, ridge highlight, deep eaves.
  px(ctx, 0, 8, 96, 30, P.roof.mid);
  for (let y = 12; y < 36; y += 5) px(ctx, 0, y, 96, 1, P.roof.dark);
  px(ctx, 0, 8, 96, 3, P.roof.ridge);
  px(ctx, 0, 34, 96, 4, P.roof.dark);
  // Slight roof taper for silhouette interest.
  px(ctx, 0, 8, 6, 4, P.roof.light);
  px(ctx, 90, 8, 6, 4, P.roof.light);
  // Chimney.
  px(ctx, 70, 0, 9, 12, P.stone.mid);
  px(ctx, 69, 0, 11, 3, P.stone.light);
  px(ctx, 70, 3, 9, 2, P.stone.dark);

  // Ground shadow strip at the base.
  ctx.fillStyle = 'rgba(24, 26, 34, 0.35)';
  ctx.fillRect(2, 76, 92, 4);
  return canvas;
}

/** Fountain: three frames, water animates in the basin and around the spout. */
export function paintFountainFrames(): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let f = 0; f < 3; f++) {
    const [canvas, ctx] = makeCanvas(40, 34);
    // Basin.
    fillEllipse(ctx, 20, 26, 19, 7, P.stone.dark);
    fillEllipse(ctx, 20, 24, 18, 6, P.stone.mid);
    fillEllipse(ctx, 20, 24, 14, 4, P.water.mid);
    fillEllipse(ctx, 22, 25, 9, 2, P.water.deep);
    // Basin rim highlight.
    fillEllipse(ctx, 20, 22, 15, 2, P.stone.light);
    fillEllipse(ctx, 20, 23, 13, 2, P.water.mid);
    // Column and upper bowl.
    px(ctx, 17, 8, 6, 14, P.stone.mid);
    px(ctx, 17, 8, 2, 14, P.stone.light);
    px(ctx, 22, 8, 1, 14, P.stone.dark);
    fillEllipse(ctx, 20, 8, 8, 3, P.stone.light);
    fillEllipse(ctx, 20, 8, 6, 2, P.water.light);
    // Animated spout and droplets.
    const drops: ReadonlyArray<[number, number]> = [
      [20, 3],
      [16 - f, 12 + f * 3],
      [24 + f, 14 + ((f * 2) % 5)],
      [13 + ((f * 3) % 4), 20 + f],
      [26 - ((f * 2) % 3), 21 + ((f + 1) % 3)],
    ];
    px(ctx, 19, 2 + (f % 2), 2, 4, P.water.sparkle);
    for (const [dx, dy] of drops) px(ctx, dx, dy, 1, 2, P.water.sparkle);
    // Ripple pixels in the basin rotate per frame.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + f * 0.7;
      px(
        ctx,
        Math.round(20 + Math.cos(a) * 10),
        Math.round(24 + Math.sin(a) * 3),
        2,
        1,
        P.water.light,
      );
    }
    frames.push(canvas);
  }
  return frames;
}

export function paintLamp(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(10, 28);
  px(ctx, 4, 8, 2, 18, P.iron);
  px(ctx, 2, 25, 6, 3, P.iron);
  px(ctx, 3, 25, 4, 1, P.stone.mid);
  // Lantern head.
  px(ctx, 2, 1, 6, 8, P.iron);
  px(ctx, 3, 2, 4, 6, P.glow);
  px(ctx, 3, 2, 4, 1, '#f4d896');
  px(ctx, 1, 0, 8, 1, P.iron);
  px(ctx, 4, 9, 2, 1, P.iron);
  return canvas;
}

/** Soft radial glow rendered under lantern light (allowed to be smooth). */
export function paintGlow(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(48, 48);
  const gradient = ctx.createRadialGradient(24, 24, 2, 24, 24, 24);
  gradient.addColorStop(0, 'rgba(232, 192, 106, 0.4)');
  gradient.addColorStop(1, 'rgba(232, 192, 106, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 48, 48);
  return canvas;
}

export function paintBarrel(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 16);
  px(ctx, 2, 2, 10, 13, P.wood.mid);
  px(ctx, 2, 2, 2, 13, P.wood.dark);
  px(ctx, 10, 2, 2, 13, P.wood.dark);
  px(ctx, 6, 2, 1, 13, P.wood.dark);
  fillEllipse(ctx, 7, 2, 5, 2, P.wood.light);
  px(ctx, 2, 5, 10, 1, P.iron);
  px(ctx, 2, 11, 10, 1, P.iron);
  return canvas;
}

export function paintCrate(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 14);
  px(ctx, 1, 1, 12, 12, P.wood.mid);
  px(ctx, 1, 1, 12, 2, P.wood.light);
  px(ctx, 1, 1, 2, 12, P.wood.light);
  px(ctx, 11, 1, 2, 12, P.wood.dark);
  px(ctx, 1, 11, 12, 2, P.wood.dark);
  // Cross brace.
  for (let i = 0; i < 10; i++) {
    px(ctx, 2 + i, 2 + i, 1, 1, P.wood.dark);
    px(ctx, 11 - i, 2 + i, 1, 1, P.wood.dark);
  }
  return canvas;
}

export function paintNoticeBoard(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(28, 26);
  // Posts.
  px(ctx, 3, 10, 3, 15, P.wood.dark);
  px(ctx, 22, 10, 3, 15, P.wood.dark);
  // Board with a small shingle top.
  px(ctx, 0, 2, 28, 14, P.wood.dark);
  px(ctx, 1, 3, 26, 12, P.wood.mid);
  px(ctx, 0, 1, 28, 2, P.wood.light);
  // Pinned parchments with ink lines.
  px(ctx, 4, 5, 9, 8, P.parchment);
  px(ctx, 5, 7, 7, 1, P.ink);
  px(ctx, 5, 9, 6, 1, P.ink);
  px(ctx, 5, 11, 7, 1, P.ink);
  px(ctx, 16, 5, 8, 6, P.parchment);
  px(ctx, 17, 7, 6, 1, P.ink);
  px(ctx, 17, 9, 5, 1, P.ink);
  px(ctx, 8, 4, 1, 1, P.brass);
  px(ctx, 19, 4, 1, 1, P.brass);
  return canvas;
}

/** Two-frame light streak used for the pond sparkle animation. */
export function paintSparkleFrames(): HTMLCanvasElement[] {
  const frames: HTMLCanvasElement[] = [];
  for (let f = 0; f < 2; f++) {
    const [canvas, ctx] = makeCanvas(10, 4);
    if (f === 0) {
      px(ctx, 1, 1, 5, 1, P.water.sparkle);
      px(ctx, 7, 2, 2, 1, P.water.light);
    } else {
      px(ctx, 3, 2, 5, 1, P.water.sparkle);
      px(ctx, 0, 1, 2, 1, P.water.light);
    }
    frames.push(canvas);
  }
  return frames;
}

/** Subtle round contact shadow rendered under characters. */
export function paintShadow(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 6);
  ctx.fillStyle = 'rgba(20, 24, 32, 0.28)';
  fillEllipse(ctx, 7, 3, 6, 2, 'rgba(20, 24, 32, 0.28)');
  return canvas;
}

/* ---------- Interior furnishings (Dawnroot Lodge) ---------- */

/** Wooden bed with linen sheets, a pillow and a folded teal quilt. */
export function paintBed(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(24, 32);
  // Frame and legs.
  px(ctx, 1, 2, 22, 29, P.wood.dark);
  px(ctx, 2, 3, 20, 27, P.wood.mid);
  px(ctx, 1, 29, 3, 3, P.wood.dark);
  px(ctx, 20, 29, 3, 3, P.wood.dark);
  // Headboard.
  px(ctx, 1, 0, 22, 4, P.wood.dark);
  px(ctx, 2, 1, 20, 2, P.wood.light);
  // Mattress linen.
  px(ctx, 3, 4, 18, 25, P.linen.base);
  px(ctx, 3, 27, 18, 2, P.linen.shade);
  // Pillow.
  px(ctx, 6, 5, 12, 6, P.linen.base);
  px(ctx, 6, 5, 12, 1, '#f0e9d8');
  px(ctx, 6, 10, 12, 1, P.linen.shade);
  // Quilt over the lower two thirds, with a folded top hem and stitching.
  px(ctx, 3, 13, 18, 16, P.quilt.base);
  px(ctx, 3, 13, 18, 2, P.quilt.light);
  px(ctx, 3, 27, 18, 2, P.quilt.shade);
  for (let y = 17; y < 27; y += 4) px(ctx, 3, y, 18, 1, P.quilt.shade);
  px(ctx, 11, 15, 2, 12, P.quilt.shade);
  return canvas;
}

/** Sturdy rectangular wooden table. */
export function paintTable(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(28, 22);
  // Legs first (visible below the top).
  px(ctx, 3, 12, 3, 9, P.wood.dark);
  px(ctx, 22, 12, 3, 9, P.wood.dark);
  // Tabletop with a bright rim and plank seams.
  px(ctx, 0, 4, 28, 10, P.wood.dark);
  px(ctx, 1, 5, 26, 8, P.wood.mid);
  px(ctx, 1, 5, 26, 2, P.wood.light);
  px(ctx, 9, 5, 1, 8, P.wood.dark);
  px(ctx, 18, 5, 1, 8, P.wood.dark);
  return canvas;
}

/** Wall shelf stocked with books and a preserving jar. */
export function paintShelf(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(30, 28);
  // Case.
  px(ctx, 0, 0, 30, 28, P.wood.dark);
  px(ctx, 2, 2, 26, 24, P.wood.mid);
  // Two shelf boards.
  px(ctx, 2, 12, 26, 2, P.wood.dark);
  px(ctx, 2, 24, 26, 2, P.wood.dark);
  // Upper shelf: book spines.
  const spines = ['#7a4a4a', '#3f7a74', '#b98a3c', '#4c5a7a', '#6d4a6e'];
  spines.forEach((color, i) => {
    px(ctx, 4 + i * 4, 4, 3, 8, color);
    px(ctx, 4 + i * 4, 4, 3, 1, P.wood.dark);
  });
  // Lower shelf: a jar and a stack of folded cloth.
  px(ctx, 5, 17, 6, 7, P.water.light);
  px(ctx, 5, 17, 6, 2, P.brass);
  px(ctx, 16, 19, 9, 2, P.linen.base);
  px(ctx, 16, 21, 9, 2, P.quilt.base);
  px(ctx, 16, 23, 9, 1, P.linen.shade);
  return canvas;
}

/** Potted broadleaf plant for interior corners. */
export function paintPlant(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(16, 22);
  // Clay pot.
  px(ctx, 4, 15, 8, 6, P.dirt.dark);
  px(ctx, 3, 14, 10, 2, P.dirt.base);
  px(ctx, 5, 20, 6, 1, '#7c5636');
  // Leaves.
  fillEllipse(ctx, 8, 8, 6, 6, P.leaf.dark);
  fillEllipse(ctx, 6, 6, 4, 4, P.leaf.mid);
  fillEllipse(ctx, 11, 7, 3, 3, P.leaf.mid);
  px(ctx, 5, 4, 2, 1, P.leaf.light);
  px(ctx, 10, 5, 2, 1, P.leaf.light);
  px(ctx, 7, 11, 2, 4, P.leaf.dark);
  return canvas;
}

/** Standing lantern on a wooden pedestal — the lodge's warm light source. */
export function paintLantern(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(12, 24);
  // Pedestal base and post.
  px(ctx, 2, 21, 8, 3, P.wood.dark);
  px(ctx, 3, 20, 6, 1, P.wood.mid);
  px(ctx, 5, 12, 2, 9, P.wood.mid);
  px(ctx, 5, 12, 1, 9, P.wood.dark);
  // Lantern cap and hanging ring.
  px(ctx, 5, 0, 2, 1, P.iron);
  px(ctx, 3, 1, 6, 2, P.iron);
  // Glass body with the flame.
  px(ctx, 2, 3, 8, 8, P.iron);
  px(ctx, 3, 4, 6, 6, P.glow);
  px(ctx, 5, 5, 2, 3, '#f4d896');
  // Bottom plate.
  px(ctx, 3, 11, 6, 1, P.iron);
  return canvas;
}

/** Simple round wooden stool. */
export function paintStool(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(12, 12);
  px(ctx, 2, 7, 2, 5, P.wood.dark);
  px(ctx, 8, 7, 2, 5, P.wood.dark);
  fillEllipse(ctx, 6, 4, 5, 3, P.wood.dark);
  fillEllipse(ctx, 6, 3, 5, 2, P.wood.mid);
  px(ctx, 3, 2, 4, 1, P.wood.light);
  return canvas;
}
