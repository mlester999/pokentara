import { describe, expect, it } from 'vitest';
import { CHAT_MESSAGE_MAX_LENGTH, chatDuplicateKey, validateChatText } from '../index';

describe('validateChatText', () => {
  it('accepts and trims normal text', () => {
    const result = validateChatText('  hello world  ');
    expect(result).toEqual({ ok: true, text: 'hello world', reason: null });
  });

  it('preserves normal Unicode text', () => {
    for (const text of ['héllo wörld', 'こんにちは', 'привет', '¡Hola! ¿Qué tal?', '🌱 hi']) {
      expect(validateChatText(text).ok, text).toBe(true);
    }
  });

  it('rejects empty and whitespace-only messages', () => {
    expect(validateChatText('').reason).toBe('empty');
    expect(validateChatText('    ').reason).toBe('empty');
    expect(validateChatText('\t \t').reason).toBe('empty');
  });

  it('rejects messages over the maximum length after trimming', () => {
    expect(validateChatText('a'.repeat(CHAT_MESSAGE_MAX_LENGTH)).ok).toBe(true);
    expect(validateChatText('a'.repeat(CHAT_MESSAGE_MAX_LENGTH + 1)).reason).toBe('too-long');
  });

  it('rejects control characters including newlines and escape codes', () => {
    const nul = String.fromCharCode(0);
    const esc = String.fromCharCode(27);
    const del = String.fromCharCode(127);
    const c1 = String.fromCharCode(148);
    for (const text of [`a${nul}b`, `a\nb`, `a${esc}[31mred`, `a${del}b`, `a${c1}b`]) {
      expect(validateChatText(text).reason, JSON.stringify(text)).toBe('control-characters');
    }
  });

  it('leaves HTML-looking text alone (rendering is text-only downstream)', () => {
    const result = validateChatText('<b>not bold</b> & <script>alert(1)</script>');
    expect(result.ok).toBe(true);
    expect(result.text).toBe('<b>not bold</b> & <script>alert(1)</script>');
  });
});

describe('chatDuplicateKey', () => {
  it('normalizes case and surrounding whitespace only', () => {
    expect(chatDuplicateKey('  Hello World ')).toBe('hello world');
    expect(chatDuplicateKey('HELLO WORLD')).toBe('hello world');
    expect(chatDuplicateKey('hello  world')).not.toBe('hello world');
  });
});
