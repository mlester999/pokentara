# Pokentara

An original top-down 2D creature-collecting browser MMO. **Phase 1 — Foundation** is complete:
a professional monorepo, a working Phaser runtime, the original Dawnroot Crossing development
town with the enterable Dawnroot Lodge interior, a reusable named-spawn map-transition system,
real animated eight-direction movement with separate walking and running, collision, camera
follow, depth sorting, a reusable interaction system, original procedural background music and
sound effects with full audio settings, a premium HUD with a non-pausing Game Menu, responsive
desktop / tablet / mobile controls, and a premium single-screen landing page drawn live from
the game's own original art.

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

Run a single app: `pnpm --filter @pokentara/game dev` (same pattern for `web`, `admin`,
`service-api`, `service-game-server`, `service-worker`).

First e2e run needs a browser once: `pnpm --filter @pokentara/game exec playwright install chromium`.

## Environment variables

Copy the `.env.example` in each app/service if you want to override defaults. Everything is
optional in Phase 1 and validated at startup; **no secrets exist anywhere in this phase.**
Never put private keys, service keys or RPC credentials in `NEXT_PUBLIC_*` variables.

| Workspace            | Variable                                                                                      | Purpose                                                   |
| -------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| apps/game            | `VITE_WEB_URL`                                                                                | Shows a real "Return to website" link in the Game Menu    |
| apps/web             | `NEXT_PUBLIC_GAME_URL`                                                                        | Play Now destination                                      |
| apps/web             | `NEXT_PUBLIC_HOW_TO_PLAY_URL` / `NEXT_PUBLIC_DOCS_URL` / `NEXT_PUBLIC_ROADMAP_URL`            | Optional overrides for the internal routes                |
| apps/web             | `NEXT_PUBLIC_DISCORD_URL` / `NEXT_PUBLIC_X_URL`                                               | Social links (hidden when unset)                          |
| apps/web             | `NEXT_PUBLIC_SPECTATE_ENABLED` + `NEXT_PUBLIC_SPECTATE_URL`                                   | Spectate button (hidden unless both set)                  |
| apps/web             | `NEXT_PUBLIC_SHOW_PLAYER_STATS` + `NEXT_PUBLIC_PLAYER_STATS_URL`                              | Future real player statistics (off in Phase 1)            |
| apps/web             | `NEXT_PUBLIC_SHOW_KENS_MINT` + `NEXT_PUBLIC_KENS_MINT_ADDRESS` + `NEXT_PUBLIC_SOLANA_NETWORK` | Public KENS mint row (validated, hidden unless plausible) |
| apps/web             | `NEXT_PUBLIC_WALLET_CONNECT_ENABLED` + `NEXT_PUBLIC_REOWN_PROJECT_ID`                         | Wallet connect (hidden without both)                      |
| services/api         | `API_PORT`, `LOG_LEVEL`                                                                       | Defaults 4001 / info                                      |
| services/game-server | `GAME_SERVER_PORT`, `LOG_LEVEL`                                                               | Defaults 4002 / info                                      |
| services/worker      | `LOG_LEVEL`, `WORKER_HEARTBEAT_MS`                                                            | Defaults info / 30000                                     |

## Database

Phase 1 uses **no database**. There are deliberately no migrations yet — Supabase (hosted)
arrives with authentication in Phase 2.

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

## Future multiplayer channels (recorded requirement — not implemented)

Approved for Phase 3, recorded centrally as `gameConfig.multiplayer.defaultChannelCapacity
= 40`: world channels default to a maximum of 40 active players; capacity is configurable
and enforced by the authoritative multiplayer server (clients can never bypass it); full
channels reject joins cleanly; channel populations must be real; reconnection should prefer
the previous channel; parties should switch together or receive a clear warning; switching
must be blocked during locked activities (battle, trade/gift settlement, map transition,
dungeon, boss instances and other authoritative activity). **No channel system, selector,
population display or API exists in Phase 1** — nothing fake is shown.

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

Only Phase 1 is implemented. There is no auth, multiplayer, chat, creatures, battles,
inventory, currency, trading, or admin functionality anywhere in this codebase — by design.
The only blockchain-adjacent surface is the deliberately narrow landing-page wallet-connect
foundation (connect / show address / disconnect) and the read-only KENS mint display; there
is no wallet auth, no signing, no balances, no transactions and no token gating. See the
roadmap in the project brief; each later system arrives in its own approved phase.
