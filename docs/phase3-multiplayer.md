# Phase 3 — Authoritative Multiplayer Core

Phase 3 turns Pokentara into a real multiplayer world: an authoritative game
server, world channels with a server-enforced 40-player capacity, live
presence, predicted-and-reconciled movement, server-validated map transitions,
World/Nearby chat and durable world-state persistence.

**Phase 3 contains no Mons, battles, quests, story, inventory, GOLD, trading,
gifting, friends, parties, private messages or KENS utilities.** Player levels
do not exist and are never displayed. Player-to-player collision is
deliberately disabled (no doorway blocking or crowd deadlocks).

---

## Architecture at a glance

```
Browser (apps/game, Phaser + React)
  │  HttpOnly pk_session cookie (never visible to JS or Phaser)
  ▼
services/api  ──── POST /realtime/ticket ────►  short-lived single-use ticket
  │                                             (HMAC-signed, 30–60s TTL)
  ▼
services/game-server  /realtime WebSocket
  • consumes the ticket (single use, replay-rejected)
  • owns ALL live state: channels, positions, presence, chat
  • fixed-tick simulation (20 Hz), snapshot broadcast (10 Hz)
  • durable checkpoints → Supabase (service role, server-only)
```

- **`packages/realtime-protocol`** — the single versioned protocol: zod-validated
  message envelopes (`v` + `type` + `data`), shared movement simulation
  (`stepPlayerMovement`), client prediction (`LocalPredictor`), remote
  interpolation (`RemoteInterpolationBuffer`), chat validation and the
  server-only ticket module (`./ticket` subpath — never bundled client-side).
- **`services/game-server`** — the authoritative world (`src/world/world.ts`),
  transport/scheduling (`src/server.ts`), validated env (`src/env.ts`),
  persistence seam (`src/world/persistence.ts`).
- **`services/api`** — `/realtime/ticket` (session-verified, onboarding-gated).
- **`apps/game`** — `src/net/client.ts` (connection lifecycle), prediction and
  reconciliation in `WorldScene`, `remotePlayers.ts` (interpolation +
  nameplates), chat/channel/connection UI.
- **`packages/world-art/src/content`** — server-safe map content (colliders,
  spawns, transitions) shared verbatim by client and server: one collision
  authority, no redrawn shapes.

## Realtime authentication

1. The authenticated browser calls `POST /realtime/ticket` on services/api
   (HttpOnly session cookie + CSRF header).
2. The API verifies the session, the verified primary wallet, completed
   onboarding, and the existing profile/character, then mints an HMAC-SHA256
   ticket: single-use `jti`, audience `pokentara-game-server`, environment
   binding (`hosted`/`fake` can never cross), 45s TTL (`REALTIME_TICKET_TTL_SECONDS`,
   15–120).
3. The browser opens the WebSocket and sends the ticket in the **first
   protocol message** (`authenticate`) — never in a URL, never stored.
4. The game server verifies the signature/expiry/audience/environment,
   consumes the `jti` (replays are rejected and the socket closed), loads the
   durable world state and assigns a channel.
5. Sockets that do not authenticate within `REALTIME_AUTH_TIMEOUT_SECONDS`
   (default 10) are closed.

The Supabase JWT and the application session cookie are never exposed to the
Phaser runtime. Wallets are never asked to re-sign for reconnects while the
application session is valid.

## Connection ownership

One active realtime connection per account. A newer authenticated connection
**replaces** the older one (`player_replaced` + close code 4003); the replaced
tab shows an honest "entered from another window" overlay with a "Play here
instead" takeover button. One account can never occupy two channel slots or
produce duplicate avatars.

## Protocol

`packages/realtime-protocol` defines `PROTOCOL_VERSION` (1) and every message
schema. Frames are JSON envelopes `{ v, type, data }` with:

- runtime zod validation on both sides; unknown types and malformed payloads
  are rejected (repeat offenders are disconnected after 5 strikes),
- 16 KiB max frame size (`MAX_MESSAGE_BYTES`), enforced at the socket,
- protocol-version mismatch → structured `protocol_error` + close (the client
  shows "refresh to update"),
- structured error codes only — no stack traces, no private data.

Client → server: `authenticate`, `client_ready`, `input`, `chat_send`,
`channel_switch_request`, `map_transition_request`, `ping`.
Server → client: `authenticated`, `initial_snapshot`, `world_snapshot`,
`player_joined`, `player_left`, `player_replaced`, `channel_state`,
`channel_switch_started`, `channel_switch_failed`, `map_transition`,
`map_transition_denied`, `chat_message`, `chat_rejected`, `protocol_error`,
`pong`.

## Channels

- Capacity **40** (`CHANNEL_CAPACITY`, validated 1–200), enforced atomically in
  the single-threaded world — there is no client-side-only check and no
  fabricated count anywhere.
- New players join the **lowest-numbered channel with space**; when every
  channel is full a new one is created (up to `MAX_CHANNELS`, default 20).
- Channel 1 always exists; empty temporary channels are removed after
  `CHANNEL_EMPTY_TTL_SECONDS` (default 60).
- A channel spans all maps: players stay in their channel when entering the
  lodge, and capacity counts every connected player in the channel regardless
  of map. Players render only same-channel, same-map players.
- The HUD selector (`Ch 1 · 12/40`) lists **real** channels with real
  populations, disables full channels, marks the current one, and mirrors the
  server-enforced switch cooldown (`CHANNEL_SWITCH_COOLDOWN_SECONDS`, default
  10). Switching is refused during map transitions and before initial sync;
  positions are preserved across switches.

## Movement

Clients send **intent** (8-way flags + run, monotonic sequence numbers), never
positions. The server:

- rate-limits inputs with a token bucket (`INPUT_RATE_LIMIT`, default 25/s —
  input flooding cannot buy extra simulated time, so speed hacks are
  impossible by construction),
- drops stale/duplicate sequences, caps the pending queue,
- integrates movement on a fixed 20 Hz tick with the **shared**
  `stepPlayerMovement` (walk 52 px/s, run 76 px/s from `gameConfig.movement`,
  normalized diagonals, axis-sliding collision, map bounds),
- broadcasts map-scoped snapshots at 10 Hz with `lastProcessedSeq` for
  reconciliation.

The local player predicts with the same function against the same colliders,
replays unacknowledged inputs on every snapshot, decays small corrections
smoothly and snaps only beyond `PREDICTION_SNAP_DISTANCE_PX`. Remote players
render ~150 ms in the past through an interpolation buffer (no extrapolation;
teleports detected; stale players freeze; walk/run animation derived from
authoritative state).

## Map transitions

Doors are server-authoritative: the client sends `map_transition_request`, the
server validates the transition id, source map and **server-side** door
proximity, then moves the player and answers `map_transition` (the client
plays the polished fade) or `map_transition_denied`. Clients can never enter
arbitrary maps or spawn coordinates. Visibility events (`player_left`/
`player_joined`) flow to both maps' audiences.

## Presence

Presence exists only after `client_ready` (post-synchronization) and is based
purely on authenticated connections. Public payloads carry: public id
(`player_accounts.public_id` — a dedicated UUID, **not** the account id),
username, appearance, map, position, facing, movement state. Wallet addresses,
emails, internal UUIDs, session ids, IPs and tokens are structurally absent
from the broadcast type. Nameplates render usernames only (no fabricated
levels), fade beyond 220 px, and can be hidden in Settings ("Player names").

## Reconnect

- Abrupt disconnects get a grace window (`REALTIME_RECONNECT_GRACE_SECONDS`,
  default 15): the avatar, channel slot and authoritative position survive.
- The client retries with bounded backoff (1s → 15s), fetching a **fresh
  ticket** each attempt; a transient drop shows a non-blocking "reconnecting"
  banner, fatal states show an honest blocking overlay (never a silent local
  fallback).
- A 25 s pong watchdog severs sockets the OS still reports open after the
  network silently died (unplugged cable, sleeping laptop), handing control
  to the normal reconnect path instead of waiting for a TCP timeout. The
  sever is local and immediate: the client detaches the dead socket and
  starts reconnecting without waiting for the WebSocket closing handshake,
  which a dead network can stall indefinitely.
- Reconnect inside grace resumes the same session (same channel, map,
  position — no leave/join flicker). After grace expires the player is
  removed, persisted, and a later reconnect rejoins normally (channel restored
  when capacity permits, else lowest available).

## Chat

Two real scopes, both server-computed:

- **World** — everyone in the same channel, across maps.
- **Nearby** — same channel **and** same map within `CHAT_NEARBY_RADIUS`
  (default 96 px), computed from authoritative positions; clients cannot
  choose recipients.

Messages: max 300 chars, trimmed, at least one meaningful character, control
characters rejected, rendered strictly as text (no HTML ever interpreted).
Server-side rate limits: 5 messages / 10 s sliding window per account +
duplicate-message throttle (5 s) + escalating 30 s cooldown after repeated
violations. A `muted` hook exists for the future admin phase (nothing in
Phase 3 sets it). Chat is not end-to-end encrypted and the docs make no such
claim.

**Persistence & retention:** accepted messages are archived server-side into
`chat_messages` (hosted mode; fake/dev mode uses bounded in-memory storage).
Retention is **14 days** (`CHAT_RETENTION_DAYS`), pruned via the service-role
`fn_prune_chat_messages()`. Live history shown to joining players is the
channel's last 50 messages from server memory; browsers have **no** read or
write path to the archive (RLS enabled, zero policies).

## Durable world state

`player_world_states` (one row per account: map, x, y, facing, reason,
timestamps) is written **only** by the game server on: map transition, channel
switch, disconnect/grace expiry, a ≥25 s positional checkpoint (never every
tick), and shutdown. Writes are fire-and-forget through a bounded queue —
persistence failures are logged (redacted) and can never stall or crash the
simulation. Invalid persisted rows (unknown map, non-finite or out-of-bounds
coordinates) fall back wholesale to the starter spawn. Browsers can read only
their own row and can write nothing.

## Health & observability

`GET /health` (and `/ready`) on the game server reports: status, auth mode,
protocol version, connection/session counts, per-channel population, tick
avg/p95/max + overrun count, snapshot timing, event-loop delay p99 and
persistence queue health — no private player data. Structured logs cover
connection accept/close, auth failure categories, channel events, reconnects,
protocol error categories, tick overruns, persistence failures and chat
rate-limit actions; tickets, signatures, JWTs, cookies and keys are never
logged.

## Environment

See `services/game-server/.env.example` and `services/api/.env.example` for
the full annotated list (`REALTIME_TICKET_SECRET`, `GAME_SERVER_PUBLIC_URL`,
`GAME_SERVER_ALLOWED_ORIGINS`, `CHANNEL_*`, `GAME_TICK_RATE`, `SNAPSHOT_RATE`,
`INPUT_RATE_LIMIT`, `CHAT_*`, Supabase service group). Production fails closed
on anything but a fully configured hosted mode: real ticket secret (the
committed fake secret is rejected), explicit origins, `wss://` public URL,
Supabase persistence. Clients receive **no** new VITE variables — the game
learns the WebSocket URL from the ticket response.

## Local multi-client testing

```bash
# Terminal 1 — fake API (mints real tickets against the in-memory gateway)
pnpm --filter @pokentara/service-api dev:fake              # port 4101

# Terminal 2 — real game server in fake mode
GAME_SERVER_PORT=4102 pnpm --filter @pokentara/service-game-server dev:fake

# Terminal 3 — game client in fake mode
VITE_POKENTARA_AUTH_MODE=fake VITE_API_URL=http://localhost:4101 \
  pnpm --filter @pokentara/game dev                        # port 5173
```

Open two browser profiles, sign in as fake wallets `onboarded` (Marky) and
`buddy` (Scout) through the web app's connect flow (or the Playwright
helpers), and both avatars share the world.

Automated suites:

```bash
pnpm --filter @pokentara/game exec playwright test tests/e2e/multiplayer.spec.ts
pnpm --filter @pokentara/service-game-server run load-test all   # synthetic load
```

The Playwright multiplayer suite runs **real** fake-wallet sign-ins, a real
API (port 4178), a real game server (4180) and a second capacity-2 game server
(4181) for full-channel spillover and switching. The load test drives 40–120
genuine WebSocket clients through movement, chat, churn, switching and lodge
transitions and prints the server's own tick/snapshot/event-loop metrics.

## Owner manual QA (two real wallets)

Single-browser first, then two browsers, then mobile. Use two different Solana
wallets in two separate browser profiles.

1. Wallet A signs in (connect → sign challenge → enter game).
2. Wallet B signs in from the second profile.
3. Confirm both land in **Channel 1** (HUD selector shows `Ch 1 · 2/40`).
4. Confirm each sees the other's avatar with the correct username and saved
   appearance (no wallet address, no level anywhere).
5. Walk and run all eight directions with A; B sees smooth, correctly
   animated movement (no teleporting, no rubber-banding).
6. A enters the lodge: B sees A disappear from the crossing. A exits: B sees
   A return at the door.
7. World chat: A sends; B receives in the World tab (works across maps too).
8. Nearby chat: stand together, A sends in Nearby; B receives. Move B far
   away (across the plaza); A sends again; B must NOT receive it.
9. Channel switch: B opens the selector and switches to another channel (if
   one exists) — the players disappear from each other; switch back — they
   reappear. Confirm the 10 s cooldown message on rapid re-switches.
10. Disconnect A's network briefly (toggle Wi-Fi): A shows the reconnecting
    banner, then resumes in the same channel at the same position; B never
    sees a duplicate avatar.
11. Open the game in a second tab with wallet A: the first tab shows the
    "entered from another window" overlay; "Play here instead" takes the
    session back.
12. Sign out A: A's avatar leaves B's world promptly.
13. Mobile (or DevTools device emulation): joystick, chat toggle/panel and
    channel selector are all reachable and non-overlapping; typing in chat
    never moves the character.

## Hosted migration (owner-gated — NOT pushed automatically)

Migration file: `supabase/migrations/20260717090000_phase3_multiplayer_world.sql`

Creates: `player_accounts.public_id` (backfilled, unique), `player_world_states`
(RLS: select-own only, zero client write paths), `chat_messages` (RLS enabled,
**zero** policies — server-only both directions), `fn_prune_chat_messages`
(service-role only), and the supporting indexes.

Validate locally first (uses the local PostgreSQL, no network):

```bash
node scripts/db-test-local.mjs
```

Push manually when ready (both gates stay `false` in every committed file):

```bash
# 1. Review what will run
supabase migration list
# 2. One-time approval for this session only
SUPABASE_REMOTE_WRITES_APPROVED=true pnpm db:push
# 3. Hosted validation (read-mostly checks)
RUN_HOSTED_SUPABASE_TESTS=true pnpm db:test:hosted
```

After pushing, set the game server's hosted env (`SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `REALTIME_TICKET_SECRET` — generate ≥32 random
chars and set the same value on services/api — `GAME_SERVER_ALLOWED_ORIGINS`,
`GAME_SERVER_PUBLIC_URL` as `wss://…/realtime`) and confirm `/health` reports
`persistence: { kind: 'supabase', healthy: true }`.

## Known limitations (deliberate Phase 3 scope)

- No Mons, battles, story, quests, inventory, GOLD, trading, gifting.
- No friends, blocking, parties or private messages.
- Player levels do not exist and are never displayed.
- Player-to-player collision is disabled by design.
- Chat moderation is foundations-only: rate limits, validation and a `muted`
  hook; the admin portal arrives in a later phase. No profanity filter.
- Chat history shown on join is the last 50 in-memory messages per channel;
  the durable archive (14-day retention) is for moderation/operations, not a
  scrollback UI.
- Fake/dev mode persistence is in-memory and intentionally non-durable.
- The load-test tool measures this machine; production capacity claims
  require the hosted environment.
