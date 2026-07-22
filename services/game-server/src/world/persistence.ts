/**
 * Durable world-state and chat persistence behind one narrow seam.
 *
 * The live world NEVER blocks on persistence: saves are fire-and-forget
 * into a bounded queue, failures are counted and logged (redacted) but can
 * never crash or stall the simulation. Browsers have no write path to any
 * of these tables — only this server-side service-role client writes them.
 *
 * - MemoryPersistence: fake/dev mode and tests (honest in-memory storage).
 * - SupabasePersistence: hosted mode, service-role key server-side only.
 */
import type { Direction8 } from '@pokentara/game-core';
import type { ChatMessagePayload } from '@pokentara/realtime-protocol';
import type { Logger } from '@pokentara/observability';

export interface StoredWorldState {
  mapId: string;
  x: number;
  y: number;
  facing: Direction8;
}

export interface PersistedChatMessage extends ChatMessagePayload {
  /** Internal account id — persisted for moderation, never broadcast. */
  accountId: string;
}

export interface PersistenceStatus {
  kind: 'memory' | 'supabase';
  healthy: boolean;
  pendingWrites: number;
  failedWrites: number;
}

export interface WorldPersistence {
  loadWorldState(accountId: string): Promise<StoredWorldState | null>;
  /** Non-blocking; queues an asynchronous durable write. */
  saveWorldState(accountId: string, state: StoredWorldState, reason: string): void;
  /** Non-blocking; queues an asynchronous durable chat insert. */
  saveChatMessage(message: PersistedChatMessage): void;
  status(): PersistenceStatus;
  /** Best-effort drain for clean shutdown (bounded by the caller). */
  flush(): Promise<void>;
}

// ---------------------------------------------------------------------------

export class MemoryPersistence implements WorldPersistence {
  readonly worldStates = new Map<string, StoredWorldState>();
  readonly chatMessages: PersistedChatMessage[] = [];

  async loadWorldState(accountId: string): Promise<StoredWorldState | null> {
    return this.worldStates.get(accountId) ?? null;
  }

  saveWorldState(accountId: string, state: StoredWorldState): void {
    this.worldStates.set(accountId, { ...state });
  }

  saveChatMessage(message: PersistedChatMessage): void {
    this.chatMessages.push(message);
    // Bounded: in-memory history is a dev convenience, not an archive.
    if (this.chatMessages.length > 1000) this.chatMessages.shift();
  }

  status(): PersistenceStatus {
    return { kind: 'memory', healthy: true, pendingWrites: 0, failedWrites: 0 };
  }

  async flush(): Promise<void> {
    // Nothing queued.
  }
}

// ---------------------------------------------------------------------------

interface SupabaseLikeClient {
  from(table: string): {
    upsert(
      values: Record<string, unknown>,
      options?: { onConflict?: string },
    ): PromiseLike<{
      error: { code?: string } | null;
    }>;
    insert(values: Record<string, unknown>): PromiseLike<{ error: { code?: string } | null }>;
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): {
        maybeSingle(): PromiseLike<{
          data: Record<string, unknown> | null;
          error: { code?: string } | null;
        }>;
      };
    };
  };
}

const MAX_PENDING_WRITES = 500;

export class SupabasePersistence implements WorldPersistence {
  private pending = 0;
  private failed = 0;
  private lastWriteOk = true;

  constructor(
    private readonly client: SupabaseLikeClient,
    private readonly logger: Logger,
  ) {}

  async loadWorldState(accountId: string): Promise<StoredWorldState | null> {
    try {
      const { data, error } = await this.client
        .from('player_world_states')
        .select('map_id, position_x, position_y, facing')
        .eq('account_id', accountId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        mapId: String(data.map_id),
        x: Number(data.position_x),
        y: Number(data.position_y),
        facing: String(data.facing) as Direction8,
      };
    } catch {
      this.logger.warn('world-state load failed', { reason: 'exception' });
      return null;
    }
  }

  saveWorldState(accountId: string, state: StoredWorldState, reason: string): void {
    if (this.pending >= MAX_PENDING_WRITES) {
      this.failed += 1;
      this.logger.warn('world-state save dropped', { reason: 'queue-full' });
      return;
    }
    this.pending += 1;
    void this.client
      .from('player_world_states')
      .upsert(
        {
          account_id: accountId,
          map_id: state.mapId,
          position_x: Math.round(state.x * 100) / 100,
          position_y: Math.round(state.y * 100) / 100,
          facing: state.facing,
          saved_reason: reason,
          saved_at: new Date().toISOString(),
        },
        { onConflict: 'account_id' },
      )
      .then(
        ({ error }) => {
          this.pending -= 1;
          this.lastWriteOk = !error;
          if (error) {
            this.failed += 1;
            this.logger.warn('world-state save failed', { code: error.code ?? 'unknown' });
          }
        },
        () => {
          this.pending -= 1;
          this.failed += 1;
          this.lastWriteOk = false;
          this.logger.warn('world-state save failed', { reason: 'exception' });
        },
      );
  }

  saveChatMessage(message: PersistedChatMessage): void {
    if (this.pending >= MAX_PENDING_WRITES) {
      this.failed += 1;
      this.logger.warn('chat persist dropped', { reason: 'queue-full' });
      return;
    }
    this.pending += 1;
    void this.client
      .from('chat_messages')
      .insert({
        id: message.id,
        channel_id: message.channelId,
        map_id: message.mapId,
        account_id: message.accountId,
        public_sender_id: message.publicId,
        username_snapshot: message.username,
        scope: message.scope,
        message_text: message.text,
        created_at: new Date(message.at).toISOString(),
      })
      .then(
        ({ error }) => {
          this.pending -= 1;
          this.lastWriteOk = !error;
          if (error) {
            this.failed += 1;
            this.logger.warn('chat persist failed', { code: error.code ?? 'unknown' });
          }
        },
        () => {
          this.pending -= 1;
          this.failed += 1;
          this.lastWriteOk = false;
          this.logger.warn('chat persist failed', { reason: 'exception' });
        },
      );
  }

  status(): PersistenceStatus {
    return {
      kind: 'supabase',
      healthy: this.lastWriteOk,
      pendingWrites: this.pending,
      failedWrites: this.failed,
    };
  }

  async flush(): Promise<void> {
    const deadline = Date.now() + 3000;
    while (this.pending > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}
