import { describe, expect, it } from 'vitest';
import type { Interactable } from '../interaction';
import {
  actionButtonState,
  canActivate,
  isInteractableAvailable,
  selectBestInteractable,
} from '../interaction';

function makeTarget(overrides: Partial<Interactable>): Interactable {
  return {
    id: 'npc-test',
    type: 'npc',
    position: { x: 100, y: 100 },
    radius: 28,
    promptLabel: 'Talk',
    priority: 1,
    enabled: true,
    ...overrides,
  };
}

describe('isInteractableAvailable', () => {
  it('is available inside the radius', () => {
    expect(isInteractableAvailable({ x: 110, y: 100 }, 's', makeTarget({}))).toBe(true);
  });

  it('is unavailable outside the radius', () => {
    expect(isInteractableAvailable({ x: 140, y: 100 }, 's', makeTarget({}))).toBe(false);
  });

  it('is unavailable when disabled', () => {
    expect(isInteractableAvailable({ x: 100, y: 100 }, 's', makeTarget({ enabled: false }))).toBe(
      false,
    );
  });

  it('honors a facing requirement when present', () => {
    const target = makeTarget({ requiredFacing: ['n', 'ne', 'nw'] });
    expect(isInteractableAvailable({ x: 100, y: 110 }, 'n', target)).toBe(true);
    expect(isInteractableAvailable({ x: 100, y: 110 }, 's', target)).toBe(false);
  });
});

describe('selectBestInteractable', () => {
  it('returns null when nothing is in range', () => {
    expect(selectBestInteractable({ x: 0, y: 0 }, 's', [makeTarget({})])).toBeNull();
  });

  it('prefers higher priority even when farther away', () => {
    const near = makeTarget({
      id: 'sign',
      type: 'sign',
      priority: 1,
      position: { x: 105, y: 100 },
    });
    const far = makeTarget({ id: 'npc', priority: 2, position: { x: 115, y: 100 } });
    const best = selectBestInteractable({ x: 100, y: 100 }, 's', [near, far]);
    expect(best?.id).toBe('npc');
  });

  it('breaks priority ties by distance', () => {
    const near = makeTarget({ id: 'a', position: { x: 104, y: 100 } });
    const far = makeTarget({ id: 'b', position: { x: 112, y: 100 } });
    const best = selectBestInteractable({ x: 100, y: 100 }, 's', [far, near]);
    expect(best?.id).toBe('a');
  });

  it('breaks exact ties deterministically by id', () => {
    const a = makeTarget({ id: 'a', position: { x: 110, y: 100 } });
    const b = makeTarget({ id: 'b', position: { x: 110, y: 100 } });
    const best = selectBestInteractable({ x: 100, y: 100 }, 's', [b, a]);
    expect(best?.id).toBe('a');
  });
});

describe('actionButtonState', () => {
  it('is hidden with no label when there is no target', () => {
    expect(actionButtonState(null)).toEqual({
      visible: false,
      label: '',
      targetId: null,
      targetType: null,
    });
  });

  it('is visible with the target label and type', () => {
    const state = actionButtonState(makeTarget({ promptLabel: 'Inspect', type: 'sign' }));
    expect(state).toEqual({
      visible: true,
      label: 'Inspect',
      targetId: 'npc-test',
      targetType: 'sign',
    });
  });
});

describe('canActivate', () => {
  it('always allows the first activation', () => {
    expect(canActivate(null, 1000, 350)).toBe(true);
  });

  it('blocks activations inside the cooldown window', () => {
    expect(canActivate(1000, 1200, 350)).toBe(false);
  });

  it('allows activation after the cooldown elapses', () => {
    expect(canActivate(1000, 1350, 350)).toBe(true);
  });
});
