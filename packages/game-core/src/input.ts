/** Tag names whose focus means the user is typing. */
const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * True when keyboard events should be treated as text entry rather than
 * gameplay input (focused form field or contenteditable region).
 */
export function isTypingTarget(
  tagName: string | null | undefined,
  isContentEditable: boolean,
): boolean {
  if (isContentEditable) return true;
  if (!tagName) return false;
  return TYPING_TAGS.has(tagName.toUpperCase());
}

export interface GameInputGateOptions {
  typing: boolean;
  gameplayBlocked: boolean;
  windowFocused: boolean;
}

/** Single decision point for whether gameplay may consume input this frame. */
export function shouldProcessGameInput(opts: GameInputGateOptions): boolean {
  return !opts.typing && !opts.gameplayBlocked && opts.windowFocused;
}
