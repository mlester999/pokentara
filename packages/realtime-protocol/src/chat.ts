/**
 * Chat text validation shared by client (pre-flight) and server
 * (authoritative). Messages render strictly as text — no HTML is ever
 * interpreted — so validation only enforces size, substance and the absence
 * of control-character abuse while preserving normal Unicode text.
 */
import { CHAT_MESSAGE_MAX_LENGTH } from './constants';

export type ChatScope = 'world' | 'nearby';

export type ChatTextRejection = 'empty' | 'too-long' | 'control-characters';

export interface ChatTextResult {
  ok: boolean;
  /** Trimmed text ready for broadcast when ok. */
  text: string;
  reason: ChatTextRejection | null;
}

/** C0 (0x00-0x1F), DEL (0x7F) and C1 (0x80-0x9F) control characters —
 * including newlines: chat messages are single-line text. */
function isControlCodePoint(codePoint: number): boolean {
  return codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f);
}

export function containsControlCharacters(text: string): boolean {
  for (const ch of text) {
    const codePoint = ch.codePointAt(0);
    if (codePoint !== undefined && isControlCodePoint(codePoint)) return true;
  }
  return false;
}

export function validateChatText(raw: string): ChatTextResult {
  const text = raw.trim();
  if (text.length === 0) return { ok: false, text: '', reason: 'empty' };
  if (text.length > CHAT_MESSAGE_MAX_LENGTH) return { ok: false, text: '', reason: 'too-long' };
  if (containsControlCharacters(text)) return { ok: false, text: '', reason: 'control-characters' };
  return { ok: true, text, reason: null };
}

/** Canonical form used by duplicate-message throttling. */
export function chatDuplicateKey(text: string): string {
  return text.trim().toLowerCase();
}
