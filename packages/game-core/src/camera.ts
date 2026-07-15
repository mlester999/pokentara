import type { Rect } from './collision';

/**
 * Integer camera zoom for crisp pixel art: the smallest whole-number zoom
 * that lets the camera cover the viewport without showing space outside the
 * world bounds, clamped to a configured comfort range.
 */
export function computeIntegerZoom(
  viewportW: number,
  viewportH: number,
  worldW: number,
  worldH: number,
  minZoom: number,
  maxZoom: number,
): number {
  const needW = Math.ceil(viewportW / worldW);
  const needH = Math.ceil(viewportH / worldH);
  return Math.min(maxZoom, Math.max(minZoom, needW, needH));
}

/**
 * Camera bounds for a map at a given zoom. Maps larger than the visible
 * area clamp normally to their own edges; a map smaller than the visible
 * area (small interiors at the max zoom) gets symmetric negative bounds on
 * that axis so the room renders centered instead of pinned to the top-left.
 */
export function computeCameraBounds(
  viewportW: number,
  viewportH: number,
  zoom: number,
  worldW: number,
  worldH: number,
): Rect {
  const visibleW = viewportW / zoom;
  const visibleH = viewportH / zoom;
  const w = Math.max(worldW, visibleW);
  const h = Math.max(worldH, visibleH);
  return {
    x: worldW >= visibleW ? 0 : -(visibleW - worldW) / 2,
    y: worldH >= visibleH ? 0 : -(visibleH - worldH) / 2,
    w,
    h,
  };
}
