/** Shared test scaffolding: env fixtures, app factory, cookie helpers. */
import type { FastifyInstance, InjectOptions } from 'fastify';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from '@pokentara/account-core';
import { createLogger } from '@pokentara/observability';
import { loadEnv } from '../env';
import { buildServer } from '../server';
import { FakeGateway } from '../testing/fake-gateway';
import { TEST_JWT_KEY_ID, TEST_JWT_PRIVATE_KEY_BASE64 } from '../testing/test-signing-key';

export type InjectResponse = Awaited<ReturnType<FastifyInstance['inject']>>;

export const WEB_ORIGIN = 'http://localhost:3005';
export const GAME_ORIGIN = 'http://localhost:4173';

export const configuredSource: Record<string, string> = {
  POKENTARA_AUTH_MODE: 'fake',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key-for-tests-only-not-real',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key-for-tests-only-not-real',
  POKENTARA_JWT_PRIVATE_KEY: TEST_JWT_PRIVATE_KEY_BASE64,
  POKENTARA_JWT_KEY_ID: TEST_JWT_KEY_ID,
  SOLANA_NETWORK: 'devnet',
  WEB_ORIGIN,
  GAME_ORIGIN,
  REALTIME_TICKET_SECRET: 'test-realtime-ticket-secret-0123456789abcdef',
  GAME_SERVER_PUBLIC_URL: 'ws://localhost:4102/realtime',
};

/** A complete, valid hosted-production environment for fail-closed tests. */
export const hostedProductionSource: Record<string, string> = {
  ...configuredSource,
  POKENTARA_AUTH_MODE: 'hosted',
  NODE_ENV: 'production',
  GAME_SERVER_PUBLIC_URL: 'wss://realtime.pokentara.example/realtime',
};

export interface TestApp {
  app: FastifyInstance;
  fake: FakeGateway;
}

export async function makeApp(sourceOverrides: Record<string, string> = {}): Promise<TestApp> {
  const env = loadEnv({ ...configuredSource, ...sourceOverrides });
  const fake = new FakeGateway();
  const logger = createLogger({ service: 'api-test', level: 'error' });
  const app = await buildServer({ env, gateway: fake, logger });
  return { app, fake };
}

export function makeUnconfiguredApp(): Promise<FastifyInstance> {
  const env = loadEnv({});
  const logger = createLogger({ service: 'api-test', level: 'error' });
  return buildServer({ env, gateway: null, logger });
}

/** Standard headers that satisfy the CSRF gate for mutations. */
export function mutationHeaders(origin: string = WEB_ORIGIN): Record<string, string> {
  return { origin, [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE };
}

export function postJson(
  app: FastifyInstance,
  url: string,
  payload: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url,
    payload: payload as InjectOptions['payload'],
    headers: { ...mutationHeaders(), ...extraHeaders },
  });
}

/** Extract a `cookie:` request header echoing every Set-Cookie from `res`. */
export function cookiesFrom(...responses: InjectResponse[]): string {
  const pairs: string[] = [];
  for (const res of responses) {
    for (const cookie of res.cookies) {
      if (cookie.value === '') continue; // cleared cookie
      pairs.push(`${cookie.name}=${cookie.value}`);
    }
  }
  return pairs.join('; ');
}

export function findCookie(res: InjectResponse, name: string) {
  return res.cookies.find((cookie) => cookie.name === name);
}
