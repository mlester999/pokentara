# Pokentara Phase 2 — Owner setup for hosted Supabase (wallet-only auth)

Everything in this guide is an **owner action**. No step requires Docker.
Until you complete these steps the repository still works in development:
the API answers `503 auth-not-configured` on account routes, the web account
pages show an honest "not configured" state, and the game runs in the
clearly-labeled Phase 1 local Wanderer mode. Production behaves differently
on purpose: it requires the explicit `hosted` authentication mode and FAILS
CLOSED (configuration-error states, never Wanderer) until configured.

Pokentara uses **wallet-only authentication**: a player proves ownership of
a Solana wallet by signing a one-time server challenge; the API verifies the
signature and issues the Pokentara session. **Supabase Auth (email/password)
is not used at all** — Supabase provides Postgres, migrations, RLS and
durable game records only. There are no email templates, no redirect URLs
and no password policies to configure.

Database access for a player runs under a short-lived (300 s) **ES256** JWT
that the API mints itself with a **Pokentara-generated private signing key**.
Supabase trusts these tokens through its **JWT Signing Keys** system: you
import the generated **private JWK** into the project's JWT Signing Keys
dashboard (that is the supported import format — not a public PEM), Supabase
stores it, exposes **only the public portion** through the project's JWKS
endpoint, and verifies the API's tokens by their `kid`. Supabase will **not
let you extract the private key again after import**, so the locally
generated files are your only copy — the API keeps using its own secure copy
of the same key. The legacy shared project JWT secret
(`SUPABASE_JWT_SECRET`) is **not used** — the API refuses to start while it
is set anywhere.

Placeholders like `<project-ref>` are examples — never commit real values.
Real values belong only in local `.env` files (gitignored) and your
deployment platform's secret storage.

## 1. Create or select the hosted Supabase project

1. Sign in at <https://supabase.com/dashboard>.
2. Create a new project (any region close to your players). Choose a strong
   database password and store it in your password manager.
3. Wait for provisioning to finish.

## 2. Keep Supabase Auth switched off

Pokentara never calls Supabase Auth. In the Dashboard under
**Authentication → Providers**, leave every provider (including Email)
**disabled** so no parallel signup path exists. There is nothing else to
configure here: no email templates, no redirect URLs, no password rules.
Identity lives in `public.player_accounts`, created exclusively by the API
after cryptographic wallet-signature verification.

## 3. Collect the project values

Dashboard → **Project Settings**:

- **General → Project ID** — this is `<project-ref>` (also visible in the
  project URL: `https://supabase.com/dashboard/project/<project-ref>`).
- **API → Project URL** — becomes `SUPABASE_URL`
  (`https://<project-ref>.supabase.co`).
- **API → anon public key** — becomes `SUPABASE_ANON_KEY`. This key is safe
  to hand to the API service; it is still never placed in browser bundles by
  this codebase.
- **API → service_role key** — becomes `SUPABASE_SERVICE_ROLE_KEY`.
  **This key bypasses Row Level Security.** Store it only in
  `services/api/.env` locally and in server-side secret storage in
  production. Never in `NEXT_PUBLIC_*`/`VITE_*`, never in a commit, never in
  a chat/log/screenshot.
- **Database → Connection string (URI)** — becomes `SUPABASE_DATABASE_URL`
  (only needed for database tests against the hosted project).

The **JWT Secret** shown on the API page is deliberately **not collected**:
Pokentara signs its own account JWTs with the key you generate next.

## 4. Generate the Pokentara ES256 signing key

Generate the key artifacts locally:

```bash
node scripts/generate-jwt-signing-key.mjs
```

One execution creates ONE keypair and every artifact both sides need, in the
gitignored `.secrets/pokentara-jwt/` directory, and never prints private
material to the terminal:

- `pokentara-jwt-es256.private.pem` — the PRIVATE key (PKCS#8, file mode
  0600). The API's `POKENTARA_JWT_PRIVATE_KEY`. Never share it, never
  commit it, never paste it into chat.
- `pokentara-jwt-es256.import.jwk.json` — the **import-ready private JWK**
  (contains the private component `d`; mode 0600). This is the file you
  import into Supabase's JWT Signing Keys in the next step. Its field set
  matches the official `supabase gen signing-key --algorithm ES256` output,
  including a generated stable `kid` (a UUID).
- `pokentara-jwt-es256.public.pem` / `pokentara-jwt-es256.public.jwk.json` —
  the PUBLIC half (no `d`), for local verification only.
- `pokentara-jwt-es256.metadata.json` — safe metadata: kid, algorithm,
  curve, creation time, public-key fingerprint, filenames. No secrets.
- `pokentara-jwt-es256.env` — the two ready-to-copy `services/api/.env`
  lines (`POKENTARA_JWT_PRIVATE_KEY` as base64-encoded PEM +
  `POKENTARA_JWT_KEY_ID`; mode 0600).

Store the private files (`.private.pem`, `.import.jwk.json`, `.env`) in your
password manager or secret store **before** importing. **Supabase will not
let you extract the imported private key afterward** — these files are your
only copy, and anyone holding them can mint database-access tokens for any
account, so treat them exactly like the service-role key.

Alternative: the pinned CLI can generate the same import format —
`pnpm exec supabase gen signing-key --algorithm ES256` — but it prints the
private JWK to the terminal, so if you use it, redirect the output straight
into a protected file inside `.secrets/pokentara-jwt/` and keep one single
keypair: never give Supabase and the API unrelated keys. The repository
generator is preferred because it produces all artifacts with one consistent
kid and prints nothing private.

## 5. Import and activate the signing key in Supabase

Supabase trusts the API's tokens only after the key is imported **and
activated**:

1. Dashboard → **Project Settings → JWT Signing Keys** (the exact menu name
   may vary as Supabase evolves the feature).
2. Choose the option to **import an existing signing key** and provide the
   contents of `pokentara-jwt-es256.import.jwk.json` — the **private JWK**
   including `d`. That is the supported import format; a public-only key
   cannot be imported as a signing key.
3. Confirm the `kid` Supabase displays for the imported key is **exactly**
   the kid from the file/metadata (`POKENTARA_JWT_KEY_ID`). The API stamps
   this kid into every JWT header; Supabase uses it to select the key.
4. The imported key starts on **standby**. Activate it (standby → in use)
   through the dashboard's rotate/activate workflow so it becomes an
   accepted verification key.
5. Wait for propagation, then confirm the project's JWKS endpoint —
   `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` —
   lists a key with the matching kid (public portion only; `d` is never
   exposed there).
6. Acknowledge each completed step for the readiness doctor in the root
   `.env`: `POKENTARA_JWT_SIGNING_KEY_IMPORTED=true` after step 2, and
   `POKENTARA_JWT_SIGNING_KEY_ACTIVATED=true` after step 4. These are
   honest bookkeeping, not proof — real acceptance is verified by the
   hosted player-JWT/RLS tests after the migration push.
7. Run the local consistency check:

   ```bash
   pnpm phase2:verify-signing-key
   ```

   It confirms (locally, no remote action) that the private PEM, import
   JWK and public artifacts are one ES256 P-256 keypair with one kid, and
   that a token signed with the API's key verifies against the public
   values Supabase will expose via JWKS.

The API's tokens carry `iss=pokentara-api` and `aud=authenticated` by
default. If your Supabase project is configured to expect a different
issuer/audience for these JWTs, set `POKENTARA_JWT_ISSUER` /
`POKENTARA_JWT_AUDIENCE` to match — otherwise leave them unset.

## 6. Create the Reown Cloud project (wallet connection)

The web client drives wallets through Reown AppKit (Solana).

1. Sign in at <https://cloud.reown.com> (free tier).
2. Create a project for Pokentara and copy its **Project ID** — it becomes
   `NEXT_PUBLIC_REOWN_PROJECT_ID` (public, but still environment-managed).
3. Add your production web origin to the project's allowed domains when you
   deploy.

## 7. Set the environment variables

`services/api/.env` (create from `.env.example`):

```
POKENTARA_AUTH_MODE=hosted
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service role key>
POKENTARA_JWT_PRIVATE_KEY=<base64 PEM line from pokentara-jwt-es256.env>
POKENTARA_JWT_KEY_ID=<kid from the import JWK, as displayed by Supabase>
SOLANA_NETWORK=mainnet-beta
WEB_ORIGIN=http://localhost:3000
GAME_ORIGIN=http://localhost:5173
```

Do **not** set `SUPABASE_JWT_SECRET` — the API fails startup while it is
present, precisely so no deployment silently keeps the legacy signer.

Root `.env` (create from `.env.example`): the two safety gates stay `false`,
plus `SUPABASE_PROJECT_REF`, optionally `SUPABASE_DATABASE_URL`, and the two
signing-key acknowledgments from step 5
(`POKENTARA_JWT_SIGNING_KEY_IMPORTED` / `POKENTARA_JWT_SIGNING_KEY_ACTIVATED`).

`apps/web/.env.development.local` (loaded by `next dev` only, never by builds):

```
NEXT_PUBLIC_POKENTARA_AUTH_MODE=hosted
NEXT_PUBLIC_API_URL=http://localhost:4001
NEXT_PUBLIC_GAME_URL=http://localhost:5173
NEXT_PUBLIC_WALLET_CONNECT_ENABLED=true
NEXT_PUBLIC_REOWN_PROJECT_ID=<reown project id>
NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta
```

`apps/game/.env.development.local`:

```
VITE_POKENTARA_AUTH_MODE=hosted
VITE_API_URL=http://localhost:4001
VITE_WEB_URL=http://localhost:3000
```

The mode is explicit on every surface: `hosted` is the only production value
(`fake` and `disabled` are development-only and are rejected by production
startup and production builds). `SOLANA_NETWORK` and
`NEXT_PUBLIC_SOLANA_NETWORK` must agree — the API binds every challenge to
its configured network and rejects mismatches. The private signing key and
service-role key exist ONLY in `services/api/.env` / server-side secret
storage — there is no `NEXT_PUBLIC_*`/`VITE_*` variant of either.

Production uses the same names with production origins, plus
`AUTH_COOKIE_DOMAIN` when web/game/api live on subdomains of one domain
(e.g. `AUTH_COOKIE_DOMAIN=.pokentara.example`). The web, game and API must
share one registrable domain in production — the session cookie is
`SameSite=Lax` and is deliberately never weakened to `None`.

## 8. Run the read-only readiness doctor

Before touching anything remote:

```bash
pnpm phase2:doctor
```

The doctor is strictly read-only — it never links, pushes, imports keys,
mutates remote configuration or prints secret values. It reports PASS /
WARNING / BLOCKED for the CLI, environment completeness, the ES256 signing
key (format, key id, algorithm, issuer/audience), the local import-JWK
artifact and its consistency with the configured key, the import and
activation acknowledgments, any lingering legacy `SUPABASE_JWT_SECRET`,
origins, cookie configuration, both safety gates, migration files and the
link state. Even a fully acknowledged setup reports at most WARNING — never
a clean PASS — until the hosted JWKS/RLS validation has actually run. Fix
anything BLOCKED before continuing.

## 9. Link the project and approve the migration push

```bash
pnpm install                       # installs the pinned supabase CLI
pnpm exec supabase login           # opens a browser; uses your account
pnpm exec supabase link --project-ref <project-ref>
```

The link state lives in `supabase/.temp` (gitignored). CONFIRM the target
before any write — the linked ref must be the project you created for
Pokentara:

```bash
cat supabase/.temp/project-ref   # must print <project-ref>
```

The remote-write gate stays closed by default. When — and only when — you
want to apply `supabase/migrations/20260716090000_phase2_wallet_accounts.sql`
to the hosted project:

```bash
SUPABASE_REMOTE_WRITES_APPROVED=true pnpm db:push
```

A missing or false value stops before any remote mutation. **Set the gate
back to false immediately after the push.** Then run the linter against the
hosted schema:

```bash
pnpm exec supabase db lint --linked
```

## 10. Run the database tests (optional but recommended)

- **Locally without Docker**: any PostgreSQL 15+ install works —
  see `supabase/tests/local/README-style header in supabase-shim.sql`, or run
  `node scripts/db-test-local.mjs` if PostgreSQL binaries are on this machine.
- **Against the hosted project** (only after the push above; the pgTAP suite
  runs in one rolled-back transaction and uses only synthetic accounts). The
  wrapper refuses to run unless a project is linked AND both safety gates are
  explicitly opened for this one invocation:

  ```bash
  RUN_HOSTED_SUPABASE_TESTS=true SUPABASE_REMOTE_WRITES_APPROVED=true pnpm db:test:hosted
  ```

Never point tests at a project holding real player data. Set both gates back
to false afterwards.

## 11. Verify with two real wallets

Use two Solana wallets you control (browser-extension wallets on devnet are
fine while `SOLANA_NETWORK=devnet`; never use a wallet holding meaningful
funds for testing).

1. Start everything locally (`pnpm dev`, or the individual apps).
2. Open the web app, choose **Connect Wallet**, connect wallet A and select
   **Sign to Enter**. Read the wallet prompt: it must show the Pokentara
   challenge message (domain, address, nonce, expiry) and clearly be a
   message signature — **never** a transaction, token approval or transfer.
3. Reject the signature once — the flow must surface a friendly
   "signature declined" state and let you retry.
4. Sign for real → first login creates the account → onboarding: choose a
   username, create the human character, and confirm you land in Dawnroot
   Crossing with your username in the HUD.
5. Sign out, reconnect the same wallet A, sign again — the SAME account and
   character must return (no duplicate account).
6. Open `http://localhost:3000/?ref=<your code>` in a second browser
   profile, authenticate with wallet B, onboard, and confirm the referral
   page of account A now shows one referred traveler.
7. Confirm account B cannot see account A's data anywhere (profiles are
   RLS-isolated; the API only ever returns the session account's own rows).
8. Sign out of the web on profile A, reload the game — it must bounce to
   connect-and-sign and return to the game after signing (cross-app session).
9. On the Wallet settings page, use "Sign out everywhere" on account A while
   a second browser is signed in to account A — the second browser must be
   signed out on its next request.
10. While signed in, use **Disconnect** in the site's wallet menu (landing
    page address popover) — this both disconnects the wallet provider and
    ends the Pokentara session. Reload the game — it must return to the
    unauthenticated state (no lingering entry). Note: disconnecting from
    inside the wallet extension is invisible to the server; the session then
    ends by Sign out, expiry, or the next explicit site-side disconnect.
11. Record what you verified (date, project ref, pass/fail per step) in your
    own notes; the repository intentionally stores no credentials or results.

## 12. Rotate the signing key when needed

Rotation is a configuration change — no schema change, no migration. Two
timing windows matter: a just-minted Pokentara token stays valid for up to
**300 seconds**, and Supabase's JWKS endpoint is **cached/propagated with a
delay**, so verifiers may briefly keep using the previous key set. Supabase
signing keys move through a lifecycle: **standby → in use (current) →
previously used → revoked**.

1. Generate a NEW key set into a separate directory so the current one
   stays intact: `node scripts/generate-jwt-signing-key.mjs
.secrets/pokentara-jwt-next`.
2. Store the new private files securely (Supabase will not let you extract
   the key after import).
3. Import the NEW `pokentara-jwt-es256.import.jwk.json` into the project's
   JWT Signing Keys. It arrives on **standby** alongside the current key.
4. Wait until the JWKS endpoint lists the new kid, then activate the new
   key (standby → in use). The old key moves to **previously used** — it
   must stay there, still accepted for verification, NOT revoked.
5. Update `POKENTARA_JWT_PRIVATE_KEY` and `POKENTARA_JWT_KEY_ID` in the
   API's environment to the new key and deploy/restart the API.
6. Run `pnpm phase2:verify-signing-key .secrets/pokentara-jwt-next` and
   verify a real login end-to-end on the new kid.
7. Only after ALL of the following, revoke/remove the old key and securely
   delete its local private files: the new key is recognized in JWKS, the
   deployed API signs with the new kid, the maximum old-JWT lifetime
   (300 s) has passed since the API switched, and the JWKS
   propagation/cache window has passed.
8. Replace `.secrets/pokentara-jwt/` with the new directory's contents so
   the doctor's consistency check tracks the active key.

If the private key ever leaks, run the same sequence immediately and move
straight to revoking the old key as soon as the deployed API signs with the
new kid — accept that any in-flight 300-second tokens from the leaked key
die early. If the key is lost (not leaked), generate and import a new one
the same way; nothing in the database depends on the old key.

## 13. Keep secrets out of everything

Never paste the service-role key, the ES256 private signing key (PEM or
import JWK), anon key, database URL or any session cookie into chat
messages, screenshots, issues or commits. The private JWK goes to exactly
one place outside your machine: the Supabase JWT Signing Keys import form.
If the service-role key leaks, rotate it in the dashboard immediately
(Project Settings → API); if the signing key leaks, rotate it per step 12.
Wallet seed phrases and private keys are never requested by Pokentara and
must never be typed anywhere in this project.

## 14. Keep the gates closed

Set `SUPABASE_REMOTE_WRITES_APPROVED=false` and `RUN_HOSTED_SUPABASE_TESTS=false`
(or unset them) again after any approved run. CI and agents must never run
remote migrations or hosted tests on their own.
