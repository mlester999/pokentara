import { describe, expect, it, vi } from 'vitest';
import { isTypingTarget, shouldProcessGameInput } from '../input';
import { createStore } from '../store';

describe('isTypingTarget', () => {
  it('treats form fields as typing targets', () => {
    expect(isTypingTarget('INPUT', false)).toBe(true);
    expect(isTypingTarget('textarea', false)).toBe(true);
    expect(isTypingTarget('SELECT', false)).toBe(true);
  });

  it('treats contenteditable as typing regardless of tag', () => {
    expect(isTypingTarget('DIV', true)).toBe(true);
  });

  it('does not treat buttons or body as typing targets', () => {
    expect(isTypingTarget('BUTTON', false)).toBe(false);
    expect(isTypingTarget('BODY', false)).toBe(false);
    expect(isTypingTarget(null, false)).toBe(false);
  });
});

describe('shouldProcessGameInput', () => {
  it('allows input only when not typing, not blocked and focused', () => {
    expect(
      shouldProcessGameInput({ typing: false, gameplayBlocked: false, windowFocused: true }),
    ).toBe(true);
    expect(
      shouldProcessGameInput({ typing: true, gameplayBlocked: false, windowFocused: true }),
    ).toBe(false);
    expect(
      shouldProcessGameInput({ typing: false, gameplayBlocked: true, windowFocused: true }),
    ).toBe(false);
    expect(
      shouldProcessGameInput({ typing: false, gameplayBlocked: false, windowFocused: false }),
    ).toBe(false);
  });
});

describe('createStore', () => {
  it('notifies subscribers on real changes only', () => {
    const store = createStore({ count: 0, label: 'a' });
    const listener = vi.fn();
    store.subscribe(listener);

    store.set({ count: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ count: 1, label: 'a' });

    // Same value → no notification (keeps React out of the frame loop).
    store.set({ count: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('supports unsubscribe', () => {
    const store = createStore({ count: 0 });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.set({ count: 5 });
    expect(listener).not.toHaveBeenCalled();
  });
});
