/**
 * Service-role separation proofs for the Supabase gateway.
 *
 * Player-scoped operations (account reads, account RPCs) must run under a
 * per-request client that authenticates with the ANON key plus a freshly
 * minted ES256 account JWT through the `accessToken` boundary — never under
 * the service-role client — so Row Level Security is the control, not
 * application-side filtering. Server-only operations (challenges, sessions,
 * wallet registration) keep the single service-role client.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '@pokentara/observability';
import { loadEnv } from '../env';
import { createSupabaseGateway } from '../gateway';
import {
  ACCOUNT_JWT_ALGORITHM,
  parseAccountSigningKey,
  publicKeyFor,
  verifyAccountJwt,
} from '../jwt';
import { TEST_JWT_KEY_ID, TEST_JWT_PRIVATE_KEY_PEM } from '../testing/test-signing-key';
import { configuredSource } from './helpers';

interface RecordedClient {
  url: string;
  key: string;
  options: { accessToken?: () => Promise<string> } | undefined;
}

const createdClients: RecordedClient[] = [];

vi.mock('@supabase/supabase-js', () => ({
  createClient: (url: string, key: string, options: RecordedClient['options']) => {
    createdClients.push({ url, key, options });
    // Minimal awaitable query-chain stub: every builder method returns the
    // chain; awaiting it (or .maybeSingle()) yields a benign error response,
    // which the gateway maps to null/error outcomes. Credentials and the
    // accessToken callback are what these tests observe.
    const response = { data: null, error: { message: 'stub-client' } };
    const chain: Record<string, unknown> = {};
    for (const method of ['from', 'select', 'insert', 'update', 'eq', 'is', 'rpc']) {
      chain[method] = () => chain;
    }
    chain.maybeSingle = () => Promise.resolve(response);
    chain.single = () => Promise.resolve(response);
    chain.then = (resolve: (value: unknown) => unknown) => resolve(response);
    return chain;
  },
}));

const ACCOUNT = '00000000-0000-4000-a000-000000000042';

function makeGateway() {
  const env = loadEnv({ ...configuredSource, POKENTARA_AUTH_MODE: 'hosted' });
  if (!env.account) throw new Error('test env must configure the account group');
  const logger = createLogger({ service: 'gateway-test', level: 'error' });
  return { gateway: createSupabaseGateway(env.account, logger), account: env.account };
}

const parsed = parseAccountSigningKey(TEST_JWT_PRIVATE_KEY_PEM);
if (!parsed.ok) throw new Error('test signing key fixture failed to parse');
const publicKey = publicKeyFor(parsed.privateKey);

beforeEach(() => {
  createdClients.length = 0;
});

describe('gateway service-role separation', () => {
  it('creates exactly one service-role client at construction, with no accessToken', () => {
    const { account } = makeGateway();
    expect(createdClients).toHaveLength(1);
    expect(createdClients[0]!.key).toBe(account.supabaseServiceRoleKey);
    expect(createdClients[0]!.options?.accessToken).toBeUndefined();
  });

  it('account reads use a per-request ANON client whose accessToken is the account ES256 JWT', async () => {
    const { gateway, account } = makeGateway();
    await gateway.getAccount(ACCOUNT);

    const playerClients = createdClients.slice(1);
    expect(playerClients).toHaveLength(1);
    const client = playerClients[0]!;
    expect(client.key).toBe(account.supabaseAnonKey);
    expect(client.key).not.toBe(account.supabaseServiceRoleKey);

    const token = await client.options!.accessToken!();
    const header = JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString()) as {
      alg: string;
      kid: string;
    };
    expect(header.alg).toBe(ACCOUNT_JWT_ALGORITHM);
    expect(header.kid).toBe(TEST_JWT_KEY_ID);
    const claims = verifyAccountJwt(token, publicKey, {
      keyId: account.accountJwt.keyId,
      issuer: account.accountJwt.issuer,
      audience: account.accountJwt.audience,
    });
    expect(claims).toMatchObject({ sub: ACCOUNT, role: 'authenticated' });
  });

  it('account RPCs run under the account JWT for the requesting account, never the service role', async () => {
    const { gateway, account } = makeGateway();
    const otherAccount = '00000000-0000-4000-a000-000000000777';
    await gateway.rpcAsAccount(ACCOUNT, 'claim_username', { p_username: 'Marky' });
    await gateway.rpcAsAccount(otherAccount, 'claim_username', { p_username: 'Other' });

    const playerClients = createdClients.slice(1);
    expect(playerClients).toHaveLength(2);
    const subs: string[] = [];
    for (const client of playerClients) {
      expect(client.key).toBe(account.supabaseAnonKey);
      const token = await client.options!.accessToken!();
      const claims = verifyAccountJwt(token, publicKey, {
        keyId: account.accountJwt.keyId,
        issuer: account.accountJwt.issuer,
        audience: account.accountJwt.audience,
      });
      expect(claims).not.toBeNull();
      subs.push(claims!.sub);
    }
    expect(subs).toEqual([ACCOUNT, otherAccount]);
  });

  it('server-only operations reuse the service-role client and mint no player JWT', async () => {
    const { gateway } = makeGateway();
    await gateway.createSession(ACCOUNT, 'hash', new Date().toISOString());
    await gateway.findSession('hash');
    await gateway.revokeAllSessions(ACCOUNT);
    await gateway.registerWalletAccount('So1anaAddre55', 'devnet');
    await gateway.resolveReferralCode('Q29SZ4S');

    // No additional clients: only the constructor's service-role client.
    expect(createdClients).toHaveLength(1);
  });
});
