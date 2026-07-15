/**
 * Minimal typed observable store used as the bridge between the Phaser
 * runtime and the React HUD. Change-driven: listeners fire only when `set`
 * produces a value that differs by shallow comparison, which keeps React
 * renders out of the per-frame hot path.
 */
export interface Store<T extends object> {
  get(): T;
  set(partial: Partial<T>): void;
  subscribe(listener: (state: T) => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<(state: T) => void>();

  return {
    get: () => state,
    set: (partial) => {
      let changed = false;
      for (const key of Object.keys(partial) as Array<keyof T>) {
        if (!Object.is(state[key], partial[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...partial };
      for (const listener of listeners) listener(state);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
