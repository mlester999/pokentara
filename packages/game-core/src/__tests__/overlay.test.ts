import { describe, expect, it } from 'vitest';
import type { OverlayState } from '../overlay';
import { initialOverlayState, isGameplayBlocked, overlayReducer } from '../overlay';

describe('overlayReducer', () => {
  it('opens a primary modal', () => {
    const state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'menu' });
    expect(state.modal).toEqual({ id: 'menu', returnTo: null });
  });

  it('never allows two primary modals — opening a conflicting modal replaces the previous one', () => {
    let state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'menu' });
    state = overlayReducer(state, { type: 'OPEN_MODAL', id: 'dialogue' });
    expect(state.modal).toEqual({ id: 'dialogue', returnTo: null });
  });

  it('escape closes the modal when no confirm is open', () => {
    let state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'menu' });
    state = overlayReducer(state, { type: 'ESCAPE' });
    expect(state.modal).toBeNull();
  });

  it('escape from settings returns to the game menu (returnTo chain)', () => {
    let state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'menu' });
    state = overlayReducer(state, { type: 'OPEN_MODAL', id: 'settings', returnTo: 'menu' });
    state = overlayReducer(state, { type: 'ESCAPE' });
    expect(state.modal).toEqual({ id: 'menu', returnTo: null });
    state = overlayReducer(state, { type: 'ESCAPE' });
    expect(state.modal).toBeNull();
  });

  it('escape closes only the highest dismissible layer: confirm before modal', () => {
    let state: OverlayState = overlayReducer(initialOverlayState, {
      type: 'OPEN_MODAL',
      id: 'menu',
    });
    state = overlayReducer(state, { type: 'OPEN_CONFIRM', id: 'discard-changes' });
    state = overlayReducer(state, { type: 'ESCAPE' });
    expect(state.confirm).toBeNull();
    expect(state.modal).toEqual({ id: 'menu', returnTo: null });
  });

  it('escape on an empty state is a no-op', () => {
    expect(overlayReducer(initialOverlayState, { type: 'ESCAPE' })).toEqual(initialOverlayState);
  });

  it('CLOSE_ALL resets everything', () => {
    let state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'settings' });
    state = overlayReducer(state, { type: 'OPEN_CONFIRM', id: 'x' });
    expect(overlayReducer(state, { type: 'CLOSE_ALL' })).toEqual(initialOverlayState);
  });
});

describe('isGameplayBlocked', () => {
  it('is false with no overlays', () => {
    expect(isGameplayBlocked(initialOverlayState)).toBe(false);
  });

  it('is true while a modal or confirm is open', () => {
    const modal = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'dialogue' });
    expect(isGameplayBlocked(modal)).toBe(true);
    const confirm = overlayReducer(initialOverlayState, { type: 'OPEN_CONFIRM', id: 'c' });
    expect(isGameplayBlocked(confirm)).toBe(true);
  });

  it('opening the game menu blocks only local input — there is no world-paused state', () => {
    const state = overlayReducer(initialOverlayState, { type: 'OPEN_MODAL', id: 'menu' });
    // Blocks the local player's movement/interaction input…
    expect(isGameplayBlocked(state)).toBe(true);
    // …and the overlay state machine carries no pause/world-freeze concept at all:
    // the entire state is just the modal stack plus an optional confirm layer.
    expect(Object.keys(state).sort()).toEqual(['confirm', 'modal']);
    // Closing the menu restores local input.
    const closed = overlayReducer(state, { type: 'ESCAPE' });
    expect(isGameplayBlocked(closed)).toBe(false);
  });
});
