/**
 * In-memory DataGateway fake for API integration tests and the development
 * harness. Implements the exact production interface so buildServer() is
 * exercised end-to-end (routing, CSRF, cookies, rate limits, REAL wallet
 * signature verification) with no network. Only the persistence layer is
 * substituted — the cryptography is never faked.
 */
import type { CharacterAppearance, OnboardingStatus, SolanaNetwork } from '@pokentara/account-core';
import type {
  AccountRecord,
  ChallengeRecord,
  DataGateway,
  RegisteredAccount,
  RpcResult,
  SessionRecord,
  WalletInfo,
} from '../gateway';

export const testAppearance: CharacterAppearance = {
  version: 1,
  bodyVariant: 'traveler',
  skinTone: 'tone-honey',
  hairStyle: 'crop',
  hairColor: 'hair-brown',
  outfitPalette: 'outfit-teal',
  accentColor: 'accent-gold',
};

export interface FakeAccount {
  id: string;
  publicId: string;
  onboardingStatus: OnboardingStatus;
  username: string | null;
  usernameChangedAt: string | null;
  appearance: CharacterAppearance | null;
  wallet: WalletInfo | null;
}

export interface RpcCall {
  fn: string;
  args: Record<string, unknown>;
  accountId: string;
}

export class FakeGateway implements DataGateway {
  accounts = new Map<string, FakeAccount>();
  /** wallet address → account id */
  walletsByAddress = new Map<string, string>();
  challenges = new Map<string, ChallengeRecord & { consumedAt: string | null }>();
  sessions = new Map<string, SessionRecord>();
  referralCodes = new Map<string, string>();

  referralEvents: Array<{ code: string; status: string }> = [];
  auditEvents: Array<{ accountId: string; eventType: string }> = [];
  rpcCalls: RpcCall[] = [];

  rpcHandler: (fn: string, args: Record<string, unknown>, accountId: string) => RpcResult = (
    fn,
  ) => {
    if (fn === 'get_referral_overview') {
      return {
        status: 'ok',
        data: { referralCode: 'Q29SZ4S', referralCount: 0, codeChangedAt: null },
      };
    }
    if (fn === 'change_referral_code') {
      return { status: 'ok', data: { referralCode: 'NEWCODE' } };
    }
    return { status: 'ok', data: { status: 'complete' } };
  };

  private accountCounter = 0;

  addAccount(record: Partial<FakeAccount>): FakeAccount {
    this.accountCounter += 1;
    const account: FakeAccount = {
      id: `00000000-0000-4000-a000-${String(this.accountCounter).padStart(12, '0')}`,
      publicId: `11111111-0000-4000-b000-${String(this.accountCounter).padStart(12, '0')}`,
      onboardingStatus: 'pending',
      username: null,
      usernameChangedAt: null,
      appearance: null,
      wallet: null,
      ...record,
    };
    this.accounts.set(account.id, account);
    if (account.wallet) this.walletsByAddress.set(account.wallet.address, account.id);
    return account;
  }

  async createChallenge(record: ChallengeRecord): Promise<'ok' | 'error'> {
    if (this.challenges.has(record.nonce)) return 'error';
    this.challenges.set(record.nonce, { ...record, consumedAt: null });
    return 'ok';
  }

  async takeChallenge(nonce: string): Promise<ChallengeRecord | null> {
    const challenge = this.challenges.get(nonce);
    if (!challenge || challenge.consumedAt !== null) return null;
    challenge.consumedAt = new Date().toISOString();
    return challenge;
  }

  async registerWalletAccount(
    walletAddress: string,
    network: SolanaNetwork,
  ): Promise<RegisteredAccount | null> {
    const existing = this.walletsByAddress.get(walletAddress);
    if (existing) {
      const account = this.accounts.get(existing);
      if (!account) return null;
      if (account.wallet) account.wallet.lastAuthenticatedAt = new Date().toISOString();
      return {
        accountId: account.id,
        created: false,
        onboardingStatus: account.onboardingStatus,
      };
    }
    const account = this.addAccount({
      wallet: {
        address: walletAddress,
        network,
        verifiedAt: new Date().toISOString(),
        lastAuthenticatedAt: new Date().toISOString(),
      },
    });
    this.auditEvents.push({ accountId: account.id, eventType: 'account_created' });
    this.auditEvents.push({ accountId: account.id, eventType: 'wallet_verified' });
    return { accountId: account.id, created: true, onboardingStatus: 'pending' };
  }

  async createSession(
    accountId: string,
    tokenHash: string,
    expiresAt: string,
  ): Promise<'ok' | 'error'> {
    if (this.sessions.has(tokenHash)) return 'error';
    this.sessions.set(tokenHash, {
      accountId,
      tokenHash,
      rotatedAt: new Date().toISOString(),
      expiresAt,
      revokedAt: null,
    });
    return 'ok';
  }

  async findSession(tokenHash: string): Promise<SessionRecord | null> {
    return this.sessions.get(tokenHash) ?? null;
  }

  async rotateSession(oldTokenHash: string, newTokenHash: string): Promise<boolean> {
    const session = this.sessions.get(oldTokenHash);
    if (!session || session.revokedAt !== null) return false;
    this.sessions.delete(oldTokenHash);
    this.sessions.set(newTokenHash, {
      ...session,
      tokenHash: newTokenHash,
      rotatedAt: new Date().toISOString(),
    });
    return true;
  }

  async touchSession(): Promise<void> {
    // last_used_at is not modeled in the fake.
  }

  async revokeSession(tokenHash: string): Promise<void> {
    const session = this.sessions.get(tokenHash);
    if (session && session.revokedAt === null) {
      session.revokedAt = new Date().toISOString();
    }
  }

  async revokeAllSessions(accountId: string): Promise<void> {
    for (const session of this.sessions.values()) {
      if (session.accountId === accountId && session.revokedAt === null) {
        session.revokedAt = new Date().toISOString();
      }
    }
  }

  async getAccount(accountId: string): Promise<AccountRecord | null> {
    const account = this.accounts.get(accountId);
    if (!account) return null;
    return {
      publicId: account.publicId,
      onboardingStatus: account.onboardingStatus,
      username: account.username,
      usernameChangedAt: account.usernameChangedAt,
      appearance: account.appearance,
      wallet: account.wallet,
    };
  }

  async rpcAsAccount(
    accountId: string,
    fn: string,
    args: Record<string, unknown>,
  ): Promise<RpcResult> {
    this.rpcCalls.push({ fn, args, accountId });
    return this.rpcHandler(fn, args, accountId);
  }

  async resolveReferralCode(code: string): Promise<boolean> {
    return this.referralCodes.has(code);
  }

  async recordReferralEvent(code: string, status: 'captured' | 'rejected'): Promise<void> {
    this.referralEvents.push({ code, status });
  }

  async recordAuditEvent(accountId: string, eventType: string): Promise<void> {
    this.auditEvents.push({ accountId, eventType });
  }

  async isUsernameTaken(normalizedUsername: string): Promise<boolean> {
    for (const account of this.accounts.values()) {
      if (account.username && account.username.toLowerCase() === normalizedUsername) return true;
    }
    return false;
  }
}
