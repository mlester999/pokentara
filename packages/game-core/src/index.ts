export {
  ZERO_VEC,
  vecLength,
  normalizeVec,
  clampMagnitude,
  movementVectorFromKeys,
  mergeMovementInput,
  type Vec2,
  type DirectionalKeys,
} from './vector';
export { ALL_DIRECTIONS, octantFromVector, resolveDirection, type Direction8 } from './direction';
export { rectsOverlap, moveWithCollision, type Rect } from './collision';
export {
  distanceTo,
  isInteractableAvailable,
  selectBestInteractable,
  actionButtonState,
  canActivate,
  type Interactable,
  type ActionButtonState,
} from './interaction';
export {
  initialOverlayState,
  overlayReducer,
  isGameplayBlocked,
  type OverlayState,
  type OverlayAction,
  type ModalId,
  type ModalState,
} from './overlay';
export {
  touchControlModes,
  interfaceScales,
  defaultSettings,
  parseSettings,
  serializeSettings,
  shouldShowTouchControls,
  type GameSettings,
  type TouchControlMode,
  type InterfaceScale,
} from './settings';
export {
  resolveRunState,
  speedForMode,
  animationTimeScale,
  type MovementMode,
  type RunStateInput,
  type MovementSpeeds,
} from './movement';
export { isTypingTarget, shouldProcessGameInput, type GameInputGateOptions } from './input';
export { computeIntegerZoom, computeCameraBounds } from './camera';
export { createStore, type Store } from './store';
export {
  initialTransitionState,
  transitionReducer,
  canRequestTransition,
  isTransitionActive,
  resolveTransition,
  resolveSpawn,
  type TransitionDef,
  type SpawnMarker,
  type TransitionPhase,
  type TransitionState,
  type TransitionEvent,
} from './transition';
export {
  VOLUME_MIN,
  VOLUME_MAX,
  clampVolume,
  effectiveGain,
  categoryGain,
  resolveMusicChange,
  resolveMusicForMap,
  canPlayEffect,
  type VolumeChannel,
  type MusicChange,
  type AreaMusicEntry,
} from './audio';
