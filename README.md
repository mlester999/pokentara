# Pokentara

An original top-down 2D creature-collecting browser MMO. **Phase 1 — Foundation** is complete:
a professional monorepo, a working Phaser runtime, the original Dawnroot Crossing development
town with the enterable Dawnroot Lodge interior, a reusable named-spawn map-transition system,
real animated eight-direction movement with separate walking and running, collision, camera
follow, depth sorting, a reusable interaction system, original procedural background music and
sound effects with full audio settings, a premium HUD with a non-pausing Game Menu, responsive
desktop / tablet / mobile controls, and a premium single-screen landing page drawn live from
the game's own original art.

**Phase 3 — Authoritative Multiplayer Core** adds real multiplayer: an authoritative game
server (`services/game-server`), world channels with a server-enforced 40-player capacity,
live presence with real populations, client-predicted / server-reconciled movement, remote
player interpolation with nameplates, server-validated map transitions, World and Nearby
chat, reconnect recovery and durable world-state persistence. See
[docs/phase3-multiplayer.md](docs/phase3-multiplayer.md) for the full architecture,
protocol, owner QA and hosted-migration instructions.

All branding lives in `packages/config` (`gameBrand`, `gameConfig`) — nothing is hardcoded
across apps. All Phase 1 art is original, generated procedurally at boot from
`packages/world-art` (no third-party or ripped assets).

## Repository layout

```
apps/
  web/           Next.js landing site (port 3000): full-viewport hero over a live
                 canvas rendering of Dawnroot Crossing, /how-to-play, /docs,
                 /roadmap, optional social links, optional KENS mint display and
                 an optional Solana wallet-connect foundation (Reown AppKit)
  game/          Vite + React + Phaser game client (port 5173)
  admin/         Next.js admin shell — explicitly not implemented yet (port 3001)
services/
  api/           Health endpoint shell (port 4001) — business endpoints arrive per phase
  game-server/   Health endpoint shell (port 4002) — Colyseus rooms arrive in Phase 3
  worker/        Heartbeat process shell — background jobs arrive per phase
packages/
  config/        Centralized branding + gameplay tuning (single source of truth)
  game-core/     Pure, unit-tested gameplay logic (movement, walk/run modes,
                 collision, interaction, overlay state machine, settings, camera)
  world-art/     Original procedural world art + map content, shared by the game
                 runtime (Phaser textures) and the website (canvas hero scene)
  ui/            Shared design tokens and base styles (premium dark interface language)
  observability/ Structured JSON logger + env validation
  eslint-config/ Shared ESLint 9 flat configs
  typescript-config/ Shared strict tsconfig bases
```

## Requirements

- Node ≥ 22
- pnpm 11 (`corepack enable` or `npm i -g pnpm`)

## Commands

```bash
pnpm install          # install all workspaces
pnpm dev              # start every app/service in dev (turbo)
pnpm build            # production builds for all workspaces
pnpm lint             # ESLint across all workspaces
pnpm typecheck        # strict tsc across all workspaces (run a build first once,
                      # Next.js generates .next/types that typecheck consumes)
pnpm test             # Vitest unit tests (game-core, observability, web)
pnpm test:e2e         # Playwright suites (apps/game world + apps/web landing)
pnpm format           # Prettier write
```

Phase 3 multiplayer suites:

```bash
pnpm --filter @pokentara/game exec playwright test tests/e2e/multiplayer.spec.ts
                      # multi-client browser tests (real fake-wallet sign-ins,
                      # real API + two real game servers, started automatically)
pnpm --filter @pokentara/service-game-server run load-test all
                      # synthetic load: 40/80/120 players, churn, switching,
                      # lodge transitions (see docs/phase3-multiplayer.md)
```

Run a single app: `pnpm --filter @pokentara/game dev` (same pattern for `web`, `admin`,
`service-api`, `service-game-server`, `service-worker`).

First e2e run needs a browser once: `pnpm --filter @pokentara/game exec playwright install chromium`.

## Environment variables

Copy the `.env.example` in each app/service if you want to override defaults. Everything is
optional in Phase 1 and validated at startup; **no secrets exist anywhere in this phase.**
Never put private keys, service keys or RPC credentials in `NEXT_PUBLIC_*` variables.

| Workspace            | Variable                                                                                                | Purpose                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| apps/game            | `VITE_WEB_URL`                                                                                          | Shows a real "Return to website" link in the Game Menu     |
| apps/web             | `NEXT_PUBLIC_GAME_URL`                                                                                  | Play Now destination                                       |
| apps/web             | `NEXT_PUBLIC_HOW_TO_PLAY_URL` / `NEXT_PUBLIC_DOCS_URL` / `NEXT_PUBLIC_ROADMAP_URL`                      | Optional overrides for the internal routes                 |
| apps/web             | `NEXT_PUBLIC_DISCORD_URL` / `NEXT_PUBLIC_X_URL`                                                         | Social links (hidden when unset)                           |
| apps/web             | `NEXT_PUBLIC_SPECTATE_ENABLED` + `NEXT_PUBLIC_SPECTATE_URL`                                             | Spectate button (hidden unless both set)                   |
| apps/web             | `NEXT_PUBLIC_SHOW_PLAYER_STATS` + `NEXT_PUBLIC_PLAYER_STATS_URL`                                        | Future real player statistics (off in Phase 1)             |
| apps/web             | `NEXT_PUBLIC_SHOW_KENS_MINT` + `NEXT_PUBLIC_KENS_MINT_ADDRESS` + `NEXT_PUBLIC_SOLANA_NETWORK`           | Public KENS mint row (validated, hidden unless plausible)  |
| apps/web             | `NEXT_PUBLIC_WALLET_CONNECT_ENABLED` + `NEXT_PUBLIC_REOWN_PROJECT_ID`                                   | Wallet connect (hidden without both)                       |
| apps/web             | `NEXT_PUBLIC_POKENTARA_AUTH_MODE` + `NEXT_PUBLIC_API_URL`                                               | Explicit auth mode + API origin (see Authentication modes) |
| apps/game            | `VITE_POKENTARA_AUTH_MODE` + `VITE_API_URL`                                                             | Explicit auth mode + API origin (see Authentication modes) |
| services/api         | `API_PORT`, `LOG_LEVEL`                                                                                 | Defaults 4001 / info                                       |
| services/api         | `POKENTARA_AUTH_MODE`                                                                                   | Explicit auth mode: hosted / fake / disabled               |
| services/api         | `SUPABASE_URL` + `SUPABASE_ANON_KEY` + `SUPABASE_SERVICE_ROLE_KEY` + `WEB_ORIGIN` + `GAME_ORIGIN`       | Phase 2 account group — required in hosted (and fake) mode |
| services/api         | `CORS_ALLOWED_ORIGINS`, `AUTH_COOKIE_NAME/DOMAIN/SECURE/SAME_SITE`                                      | Optional CORS/cookie overrides                             |
| services/api         | `REALTIME_TICKET_SECRET` + `GAME_SERVER_PUBLIC_URL` (+ `REALTIME_TICKET_TTL_SECONDS`)                   | Phase 3 realtime tickets — required in hosted mode         |
| repo root            | `SUPABASE_REMOTE_WRITES_APPROVED`                                                                       | Remote-write safety gate for `pnpm db:push` (default off)  |
| repo root            | `RUN_HOSTED_SUPABASE_TESTS`                                                                             | Hosted-test safety gate for `pnpm db:test:hosted` (off)    |
| services/game-server | `GAME_SERVER_PORT`, `LOG_LEVEL`, `POKENTARA_AUTH_MODE`                                                  | Defaults 4002 / info / disabled (health-only shell)        |
| services/game-server | `REALTIME_TICKET_SECRET` + `GAME_SERVER_ALLOWED_ORIGINS` + `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Phase 3 realtime group — required in hosted mode           |
| services/game-server | `CHANNEL_CAPACITY`, `GAME_TICK_RATE`, `SNAPSHOT_RATE`, `INPUT_RATE_LIMIT`, `CHAT_*`, `REALTIME_*`       | Multiplayer tuning (validated, safe defaults; see example) |
| services/worker      | `LOG_LEVEL`, `WORKER_HEARTBEAT_MS`                                                                      | Defaults info / 30000                                      |

The service-role key is server-only — it must never appear in `NEXT_PUBLIC_*`/`VITE_*`
variables, browser bundles, logs or commits.

## Authentication modes

Every surface selects its authentication behavior through ONE explicit mode variable
(`POKENTARA_AUTH_MODE` on the API, `NEXT_PUBLIC_POKENTARA_AUTH_MODE` on the web,
`VITE_POKENTARA_AUTH_MODE` on the game). The mode is **never inferred** from whether an
API URL happens to be set.

| Mode       | What it is                                                       | Where it is allowed       |
| ---------- | ---------------------------------------------------------------- | ------------------------- |
| `hosted`   | Real accounts through services/api + hosted Supabase             | The only production mode  |
| `fake`     | The in-memory development harness with documented fake accounts  | Development and test only |
| `disabled` | The accepted Phase 1 local Wanderer mode (art/map/movement work) | Development only          |

Fail-closed rules: production startup/builds reject `fake` and `disabled`; a production
runtime without a mode fails at startup (API) or fails closed at runtime (clients show a
configuration-error state — the game never falls back to Wanderer, and the public landing
page stays fully usable). In development a missing mode defaults to `disabled` and is
logged; setting Supabase values without an explicit mode fails API startup instead of
guessing. In hosted/fake mode any API failure (outage, 5xx, even `503
auth-not-configured`) is an error state, never an unauthenticated entry.

Developer workflows:

```bash
pnpm --filter @pokentara/game dev         # local Wanderer mode (default, labeled)
pnpm dev:api-fake                         # fake API harness on :4101 (labeled, dev-only)
pnpm --filter @pokentara/game dev:fake    # game against the fake harness (Test mode label)
pnpm phase2:doctor                        # read-only hosted-readiness report
```

The web app picks up its fake-mode values from a gitignored
`apps/web/.env.development.local` (loaded by `next dev` only — never by `next build`);
see `apps/web/.env.example`. The fake harness refuses to start with
`NODE_ENV=production`, the real API entry refuses `POKENTARA_AUTH_MODE=fake`, and both
client build pipelines reject fake/disabled production builds outright. After a
production build, `pnpm verify:prod-bundles` scans every built artifact and fails if any
fake-harness credential marker appears in it.

## Accounts (Phase 2)

One Pokentara account works across the website and the game, and **your Solana wallet is
your account** — there is no email and no password anywhere. `services/api` is the trusted
gateway: the client connects a wallet through Reown AppKit, requests a single-use
server challenge (nonce + domain + network + expiry), the wallet signs that exact message
(never a transaction), and the server verifies the ed25519 signature before issuing a
session. The browser holds a single opaque HttpOnly `pk_session` cookie (never tokens in
JavaScript, URLs or Phaser state), and both apps read the same `/auth/session` endpoint.
First signature → account creation → human character onboarding (username + appearance) →
Dawnroot Crossing; settings cover profile, wallet (verified primary wallet, sign out /
sign out everywhere) and the referral link (`/?ref=CODE`, first-touch attribution, custom
codes, 30-day cooldowns). Supabase provides Postgres + RLS only — Supabase email Auth is
not used, and database access for a player runs under a short-lived server-minted ES256
JWT whose subject is the internal account id — signed with a Pokentara-owned private key
that is also imported into the project's Supabase JWT Signing Keys, where Supabase
exposes only the public portion via JWKS and verifies with it.

Owner setup for the hosted Supabase project (keys, ES256 signing-key generation, the
Supabase JWT-signing-key import and activation, Reown project id, migration push) is
documented step-by-step in [`docs/phase2-owner-setup.md`](docs/phase2-owner-setup.md).

For local interface work without Supabase there is a clearly-labeled fake API harness that
runs the real server against an in-memory gateway (also used by Playwright):

```bash
pnpm dev:api-fake
```

## Database

Phase 2 introduces hosted Supabase (no Docker required). The schema lives in
version-controlled SQL under `supabase/migrations/` — profiles, one human character per
account, referral codes/history/attributions/events, account audit events, all behind Row
Level Security plus database constraints, with every sensitive mutation flowing through
`SECURITY DEFINER` functions keyed on `auth.uid()`.

- `pnpm phase2:doctor` prints a read-only hosted-readiness report (PASS / WARNING /
  BLOCKED); it never links, pushes, mutates or prints secrets.
- `pnpm db:push` pushes migrations to the **linked** hosted project and refuses to run
  unless `SUPABASE_REMOTE_WRITES_APPROVED=true` (the owner's remote-write gate).
- `pnpm db:test:hosted` runs the pgTAP suite against the linked project and refuses unless
  BOTH `RUN_HOSTED_SUPABASE_TESTS=true` and `SUPABASE_REMOTE_WRITES_APPROVED=true`.
- `node scripts/db-test-local.mjs` runs the full behavioral suite against a throwaway local
  PostgreSQL cluster (needs local PostgreSQL 15+ binaries, no Docker).
- `supabase/tests/database/` holds the pgTAP suite for `supabase test db --linked`.

## Controls

- **Desktop:** WASD / arrows to walk, **hold Shift to run**, `E` to interact (edge-triggered,
  no held repeat — talk, inspect, enter doors), `Esc` for the Game Menu / closing the top
  interface. Keys are ignored while typing in a field; focus loss stops movement and clears
  the run state.
- **Touch:** virtual joystick lower-left — moderate tilt walks, pushing near the edge runs
  (with hysteresis so it never flickers); contextual action button lower-right appears only
  when a valid target is in range (label/icon change per target, including `Enter`/`Exit` at
  doors).

## Game Menu (no pausing)

Pokentara is designed as an online multiplayer world, so there is deliberately **no pause
function anywhere**. The top-right gear button (or `Esc`) opens the **Game Menu**; while it is
open only the local player's movement and interaction input is blocked — Phaser scenes,
tweens, world animation and (future) server simulation all keep running. The menu contains
only real actions: Return to Game, Settings, How to Play, and Return to Website when
`VITE_WEB_URL` is configured.

## Maps and transitions

Maps are structured content in `packages/world-art` and registered centrally
(`worldMaps`, `getMapById`). Named transitions (`mapTransitions`) connect them through
named spawn markers rather than raw coordinates:

```
{ id: 'dawnroot-lodge-entry', fromMapId: 'dawnroot-crossing',
  toMapId: 'dawnroot-lodge', destinationSpawnId: 'lodge-entry-spawn' }
```

The transition controller (`apps/game/src/game/transitions.ts`) drives a pure state machine
from `@pokentara/game-core`: it validates the request, locks local input, fades to dark
(≈300 ms, shortened under reduced motion), restarts the world scene on the destination map,
places the player at the spawn marker (with facing), updates the area name and music, fades
back in and restores input. Duplicate requests (held `E`, double taps) are rejected and a
short cooldown prevents accidental instant re-entry. A loading mark appears only when map
activation genuinely takes long — never as a decorative delay.

Current world: **Dawnroot Crossing** (outdoor town) ⇄ **Dawnroot Lodge** (the lodge
interior, home of Keeper Maren). The current-map state (map id, previous map, area
name) is local Phase 1 state — no server-side position exists yet.

## Audio

All Phase 1 audio is **original, procedurally synthesized development audio** generated at
runtime with WebAudio oscillators — there are no audio files, no third-party assets, no
licensing obligations, and nothing ripped. It is deliberately replaceable: produced tracks
can later be swapped in behind the same track ids without touching scene code.

| Asset              | Source / creator              | License       | Status                       |
| ------------------ | ----------------------------- | ------------- | ---------------------------- |
| `dawnroot-day`     | Procedural (project original) | Project-owned | Temporary development music  |
| `dawnroot-lodge`   | Procedural (project original) | Project-owned | Temporary development music  |
| UI / world effects | Procedural (project original) | Project-owned | Temporary development sounds |

- One centralized audio manager (`apps/game/src/audio/audioManager.ts`) owns the
  AudioContext, master/music/effects gain buses, per-map music (short crossfade on map
  change, never duplicated), one-shot effects (menu open/close, interaction confirm, door,
  dialogue open/close) with per-effect rate limiting, autoplay unlock on the first user
  gesture, tab-visibility suspend/resume and full teardown.
- Map → track mapping lives in map content (`musicTrackId`) surfaced through `areaMusic`;
  track definitions live in `apps/game/src/audio/tracks.ts`.
- Settings provide master / music / sound-effect volume sliders (0–100) plus independent
  mutes (interface sounds share the sound-effect category). Muting never erases the saved
  volume. Everything persists locally through the existing `pokentara.settings.v1` store;
  legacy entries without audio fields migrate to safe defaults (master 80 / music 55 /
  effects 70).

## Multiplayer channels (Phase 3)

World channels are real and server-enforced (`gameConfig.multiplayer.defaultChannelCapacity
= 40`, validated `CHANNEL_CAPACITY` env): capacity is checked atomically by the
authoritative game server — clients can never bypass it; a full world spills into a newly
created channel; every population shown in the HUD selector (`Ch 1 · 12/40`) is live server
state; empty temporary channels are cleaned up; reconnection restores the previous channel
when capacity permits; switching has a server-enforced cooldown and is blocked during map
transitions. A channel spans all maps (crossing + lodge) and players render only
same-channel, same-map players. Party-aware switching arrives with parties in a later
phase. Full details: [docs/phase3-multiplayer.md](docs/phase3-multiplayer.md).

## Movement tuning (Phase 1 walk/run)

Centralized in `packages/config` → `gameConfig.movement`:

| Value                     | Setting | Notes                                              |
| ------------------------- | ------- | -------------------------------------------------- |
| Previous single speed     | 76 px/s | The original Phase 1 movement speed                |
| `walkSpeed`               | 52 px/s | 76 × 0.68 = 51.68, rounded to the nearest whole px |
| `runSpeed`                | 76 px/s | Exactly the previous speed — no increase           |
| `mobileRunEnterThreshold` | 0.80    | Joystick magnitude that engages running            |
| `mobileRunExitThreshold`  | 0.72    | Running persists until magnitude drops below this  |
| `walkAnimationRate`       | 7 fps   | Walk-cycle playback while walking                  |
| `runAnimationRate`        | 10 fps  | Walk-cycle playback while running (original rate)  |

Walking and running share the same frames; only `anims.timeScale` changes, so switching
modes mid-stride never restarts the cycle. Collision uses a swept 1px step, so run speed can
never tunnel through thin colliders even on slow frames.

## Manual QA checklist (owner acceptance)

1. `pnpm install` — completes without errors.
2. `pnpm dev` — web (3000), game (5173), admin (3001) all serve; `curl localhost:4001/health`
   and `curl localhost:4002/health` return `status: ok`; worker logs a startup line.
3. Open `http://localhost:5173`:
   - Dawnroot Crossing renders crisp; fountain water animates; pond sparkles shimmer; lamp
     glow pulses.
   - WASD walks with a visible walk cycle in all 8 directions; hold Shift → visibly faster
     run with faster footwork; release Shift mid-stride → back to walking with no animation
     restart; Shift alone moves nothing; diagonals are never faster than straight.
   - Collisions block at walk and run speed (fountain, lodge, trees, barrels, pond, border);
     sliding along walls works; occlusion in front of / behind props is correct.
   - Warden Sefa → `E · Talk`; notice board → `E · Inspect`; lodge door → `E · Enter` (fade
     into Dawnroot Lodge, talk to Keeper Maren, inspect the bed, `E · Exit` returns outside
     facing away with no accidental re-entry).
   - `Esc` opens the **Game Menu** (world keeps animating behind it; local movement stops);
     How to Play shows the Shift·Hold-to-run control row; settings persist after reload.
   - First click/keypress unlocks audio: outdoor music plays, entering the lodge crossfades
     to the interior track; audio sliders and mutes work and persist.
   - Focus loss while holding W+Shift → movement and run state stop.
4. Game touch (device emulation 390×844 / 932×430): gentle joystick tilt walks, near-full
   tilt runs, easing back below ~72% returns to walking without flicker; release stops.
5. Open `http://localhost:3000` (set `NEXT_PUBLIC_GAME_URL` first for Play Now):
   - Single full-viewport hero over the living Dawnroot scene (fountain animating below the
     content, lamp glow pulsing). No roadmap/feature-card sections anywhere.
   - How to Play / Docs / Roadmap navigate to real pages; Play Now opens the game.
   - Discord/X appear only when configured; Spectate/stats/KENS/wallet rows are absent by
     default (no fake or disabled controls).
   - At ≤900px the nav collapses into a working menu (Escape closes it).
   - Set `NEXT_PUBLIC_SHOW_KENS_MINT=true` + a valid base58 mint → truncated address row with
     a working Copy button; an invalid address keeps the row hidden.
   - Set `NEXT_PUBLIC_WALLET_CONNECT_ENABLED=true` + `NEXT_PUBLIC_REOWN_PROJECT_ID` → Connect
     Wallet appears; connect, copy address, disconnect and refresh-restore work.
6. `http://localhost:3001` — admin still honestly states it is not built yet.

## Phase discipline

Phases 1 (foundation), 2 (wallet accounts, profiles, human character creation, secure
sessions, referral foundation) and 3 (authoritative multiplayer: channels, presence,
movement, chat, durable world state) are implemented. There are still no creatures,
battles, story, quests, inventory, currency, trading, gifting, friends, parties, private
messages, referral rewards, or admin functionality anywhere in this codebase — by design.
Player levels do not exist and are never displayed. The blockchain surface is deliberately
narrow: wallet-signature authentication (a signed message proving ownership — never a
transaction, transfer or approval) plus the read-only KENS mint display. The game never
requests SOL, tokens, spending authority, seed phrases or private keys. See the roadmap in
the project brief; each later system arrives in its own approved phase.
