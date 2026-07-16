/**
 * Startup guard for the fake development harness. The harness serves fake
 * sessions and documented fake credentials, so it must be impossible to
 * start in anything that identifies as production — regardless of what the
 * rest of the environment says.
 */
export interface HarnessGuardResult {
  allowed: boolean;
  reason: string | null;
}

export function checkFakeHarnessAllowed(
  source: Record<string, string | undefined>,
): HarnessGuardResult {
  if (source.NODE_ENV === 'production') {
    return {
      allowed: false,
      reason:
        'The fake authentication harness cannot run with NODE_ENV=production. ' +
        'Production must use POKENTARA_AUTH_MODE=hosted with the real service entry.',
    };
  }
  const mode = source.POKENTARA_AUTH_MODE?.trim().toLowerCase();
  if (mode !== undefined && mode !== '' && mode !== 'fake') {
    return {
      allowed: false,
      reason: `POKENTARA_AUTH_MODE=${mode} conflicts with the fake harness (expected "fake").`,
    };
  }
  return { allowed: true, reason: null };
}
