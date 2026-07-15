import { useSyncExternalStore } from 'react';
import type { Store } from '@pokentara/game-core';

/** Subscribe a React component to one of the bridge stores. */
export function useStoreState<T extends object>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
