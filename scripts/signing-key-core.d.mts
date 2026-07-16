export interface SigningKeyCheck {
  status: 'PASS' | 'WARNING' | 'BLOCKED';
  name: string;
  detail: string;
}

export interface SigningKeyReport {
  checks: SigningKeyCheck[];
  summary: 'PASS' | 'WARNING' | 'BLOCKED';
  kid: string | null;
  fingerprint: string | null;
}

export interface SigningKeyArtifacts {
  privatePem: string | null;
  importJwkJson: string | null;
  publicPem: string | null;
  publicJwkJson: string | null;
  metadataJson: string | null;
  expectedKid?: string | null;
}

export const SIGNING_KEY_DIR: string;
export const SIGNING_KEY_FILES: {
  privatePem: string;
  importJwk: string;
  publicPem: string;
  publicJwk: string;
  metadata: string;
};

export function classifyPrivateKeyPem(
  raw: string,
): 'ok' | 'malformed' | 'not-private' | 'wrong-type' | 'wrong-curve';
export function publicKeyFingerprint(keyObject: import('node:crypto').KeyObject): string;
export function checkConfiguredKeyAgainstImportJwk(
  configuredPrivateKey: string,
  importJwkJson: string,
  configuredKid: string,
): { ok: boolean; detail: string };
export function verifySigningKeyArtifacts(inputs: SigningKeyArtifacts): SigningKeyReport;
export function renderSigningKeyReport(
  report: SigningKeyReport,
  secrets?: { privatePem?: string | null; importJwkJson?: string | null },
): string;
