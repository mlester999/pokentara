import type { Direction8 } from './direction';
import type { Vec2 } from './vector';

/** A world entity the player can interact with. */
export interface Interactable {
  /** Unique, stable content id. */
  id: string;
  /** Content type, e.g. 'npc' | 'sign'. */
  type: string;
  /** World position the interaction is measured from. */
  position: Vec2;
  /** Interaction radius in world pixels. */
  radius: number;
  /** Short imperative prompt label, e.g. 'Talk', 'Inspect'. */
  promptLabel: string;
  /** Higher priority wins when multiple targets are in range. */
  priority: number;
  enabled: boolean;
  /** Optional facing requirement; omit to allow any facing. */
  requiredFacing?: readonly Direction8[];
  metadata?: Record<string, unknown>;
}

export function distanceTo(playerPos: Vec2, target: Interactable): number {
  return Math.hypot(playerPos.x - target.position.x, playerPos.y - target.position.y);
}

export function isInteractableAvailable(
  playerPos: Vec2,
  facing: Direction8,
  target: Interactable,
): boolean {
  if (!target.enabled) return false;
  if (distanceTo(playerPos, target) > target.radius) return false;
  if (target.requiredFacing && !target.requiredFacing.includes(facing)) return false;
  return true;
}

/**
 * Select the best interaction target: available targets ranked by priority
 * (desc), then distance (asc), then id (asc) for full determinism.
 */
export function selectBestInteractable(
  playerPos: Vec2,
  facing: Direction8,
  targets: readonly Interactable[],
): Interactable | null {
  let best: Interactable | null = null;
  let bestDist = Infinity;
  for (const target of targets) {
    if (!isInteractableAvailable(playerPos, facing, target)) continue;
    const dist = distanceTo(playerPos, target);
    if (
      best === null ||
      target.priority > best.priority ||
      (target.priority === best.priority && dist < bestDist) ||
      (target.priority === best.priority && dist === bestDist && target.id < best.id)
    ) {
      best = target;
      bestDist = dist;
    }
  }
  return best;
}

export interface ActionButtonState {
  visible: boolean;
  label: string;
  targetId: string | null;
  targetType: string | null;
}

/**
 * Mobile contextual action button state: hidden entirely when no valid
 * target exists (never shown disabled), labeled from the target otherwise.
 */
export function actionButtonState(target: Interactable | null): ActionButtonState {
  if (!target) return { visible: false, label: '', targetId: null, targetType: null };
  return {
    visible: true,
    label: target.promptLabel,
    targetId: target.id,
    targetType: target.type,
  };
}

/**
 * Gate repeated interaction activations (held key, double taps).
 * Returns true when the activation should fire.
 */
export function canActivate(
  lastActivationMs: number | null,
  nowMs: number,
  cooldownMs: number,
): boolean {
  if (lastActivationMs === null) return true;
  return nowMs - lastActivationMs >= cooldownMs;
}
