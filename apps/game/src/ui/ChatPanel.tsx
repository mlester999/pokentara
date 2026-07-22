/**
 * World / Nearby chat (Phase 3). Bottom-left, collapsible; collapsed by
 * default on touch layouts so the joystick zone stays clear. Messages
 * render strictly as text nodes — no HTML is ever interpreted. Typing in
 * the input suppresses gameplay keys through the existing typing guard,
 * and focus returns to the world on close.
 */
import { useEffect, useRef, useState } from 'react';
import { CHAT_MESSAGE_MAX_LENGTH, validateChatText } from '@pokentara/realtime-protocol';
import { chatStore, deviceHasTouch, multiplayerStore, worldStore } from '../game/bridge';
import { realtimeClient } from '../net/client';
import { useStoreState } from './hooks';

export function ChatPanel() {
  const chat = useStoreState(chatStore);
  const mp = useStoreState(multiplayerStore);
  const world = useStoreState(worldStore);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const touch = deviceHasTouch();

  const visible = chat.messages.filter(
    (message) =>
      message.system ||
      (chat.activeScope === 'world'
        ? message.scope === 'world'
        : message.scope === 'nearby' && (message.mapId === null || message.mapId === world.mapId)),
  );

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [visible.length, chat.open]);

  if (!mp.enabled) return null;

  const send = () => {
    const checked = validateChatText(draft);
    if (!checked.ok) return;
    realtimeClient.sendChat(chat.activeScope, checked.text);
    setDraft('');
  };

  if (!chat.open) {
    return (
      <button
        className={`chat-toggle pk-panel ${touch ? 'chat-toggle--touch' : ''}`}
        onClick={() => chatStore.set({ open: true, unread: 0 })}
        aria-label={chat.unread > 0 ? `Open chat, ${chat.unread} unread` : 'Open chat'}
        data-testid="chat-toggle"
      >
        Chat
        {chat.unread > 0 ? (
          <span className="chat-toggle__badge" data-testid="chat-unread">
            {chat.unread > 99 ? '99+' : chat.unread}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <section
      className={`chat-panel pk-panel ${touch ? 'chat-panel--touch' : ''}`}
      aria-label="Chat"
      data-testid="chat-panel"
    >
      <header className="chat-panel__header">
        <div className="chat-panel__tabs" role="tablist" aria-label="Chat scope">
          {(['world', 'nearby'] as const).map((scope) => (
            <button
              key={scope}
              role="tab"
              aria-selected={chat.activeScope === scope}
              className={`chat-panel__tab ${chat.activeScope === scope ? 'chat-panel__tab--active' : ''}`}
              onClick={() => chatStore.set({ activeScope: scope })}
              data-testid={`chat-tab-${scope}`}
            >
              {scope === 'world' ? 'World' : 'Nearby'}
            </button>
          ))}
        </div>
        <button
          className="chat-panel__close"
          onClick={() => {
            chatStore.set({ open: false, unread: 0 });
            inputRef.current?.blur();
          }}
          aria-label="Close chat"
          data-testid="chat-close"
        >
          ×
        </button>
      </header>

      <div className="chat-panel__messages" ref={listRef} data-testid="chat-messages">
        {visible.length === 0 ? (
          <p className="chat-panel__empty">
            {chat.activeScope === 'world'
              ? 'No channel messages yet. Say hello!'
              : 'Nearby chat reaches players close to you on this map.'}
          </p>
        ) : (
          visible.map((message) => (
            <p
              key={message.id}
              className={`chat-panel__message ${message.system ? 'chat-panel__message--system' : ''}`}
            >
              {message.system ? (
                message.text
              ) : (
                <>
                  <span className="chat-panel__sender">{message.username}</span>
                  {': '}
                  {message.text}
                </>
              )}
            </p>
          ))
        )}
      </div>

      <form
        className="chat-panel__composer"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          ref={inputRef}
          className="chat-panel__input"
          type="text"
          value={draft}
          maxLength={CHAT_MESSAGE_MAX_LENGTH}
          placeholder={
            chat.activeScope === 'world' ? 'Message the channel…' : 'Say something nearby…'
          }
          aria-label={`${chat.activeScope === 'world' ? 'World' : 'Nearby'} chat message`}
          onChange={(event) => setDraft(event.target.value)}
          data-testid="chat-input"
        />
        <button
          type="submit"
          className="pk-button pk-button--primary chat-panel__send"
          disabled={!validateChatText(draft).ok || mp.status !== 'synchronized'}
          data-testid="chat-send"
        >
          Send
        </button>
      </form>
    </section>
  );
}
