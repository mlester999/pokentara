/**
 * Human-readable messages for every public account error code. Raw provider
 * errors never reach the browser (the API guarantees that); this map keeps
 * the interface language warm and free of internals.
 */

const MESSAGES: Record<string, string> = {
  // transport / infrastructure
  network: 'We could not reach Pokentara. Check your connection and try again.',
  aborted: 'The request was cancelled.',
  'rate-limited': 'Too many attempts. Please wait a moment and try again.',
  'service-unavailable': 'Pokentara accounts are temporarily unavailable. Please try again soon.',
  'auth-not-configured': 'Accounts are not configured for this deployment yet.',
  'accounts-not-configured': 'Accounts are not configured for this deployment yet.',
  'invalid-request': 'Something about that request was not right. Please check and try again.',
  forbidden: 'That request was blocked for your security. Reload the page and try again.',

  // wallet authentication
  'wallet-invalid': 'That does not look like a valid Solana wallet address.',
  'wrong-network': 'Your wallet is on a different network than this deployment uses.',
  'challenge-invalid':
    'This sign-in request is no longer valid. Request a fresh signature and try again.',
  'challenge-expired': 'The sign-in request expired. Request a fresh signature and try again.',
  'signature-invalid': 'The wallet signature could not be verified. Please try signing again.',
  'signature-rejected': 'The signature request was declined in your wallet.',
  'wallet-not-connected': 'Connect a Solana wallet first.',
  'session-error': 'Your session could not be established safely. Please sign in again.',
  unauthenticated: 'Please connect your wallet and sign in to continue.',
  'session-expired': 'Your session has expired. Please sign in again.',
  'wallet-registration-conflict': 'Sign-in raced another attempt. Please try again.',
  'account-missing': 'Your account could not be found. Please sign in again.',

  // username
  'username-too-short': 'Usernames need at least 3 characters.',
  'username-too-long': 'Usernames can be at most 16 characters.',
  'username-invalid-characters': 'Usernames may only use letters, numbers and underscores.',
  'username-leading-underscore': 'Usernames cannot start with an underscore.',
  'username-trailing-underscore': 'Usernames cannot end with an underscore.',
  'username-repeated-separator': 'Usernames cannot contain repeated underscores.',
  'username-whitespace': 'Usernames cannot contain spaces.',
  'username-reserved': 'That name is reserved. Please choose another.',
  'username-taken': 'That name is already taken. Please choose another.',
  'username-cooldown': 'Your username was changed recently. It can change again in a few weeks.',
  'username-invalid': 'That username is not valid. Please choose another.',

  // appearance
  'appearance-invalid': 'That look could not be saved. Please adjust your choices and try again.',
  'character-missing': 'Your character has not been created yet.',

  // onboarding
  'onboarding-conflict': 'Your account already has a profile. Reload to continue.',
  'profile-missing': 'Your profile has not been created yet.',

  // referral
  'referral-too-short': 'Referral codes need at least 3 characters.',
  'referral-too-long': 'Referral codes can be at most 12 characters.',
  'referral-invalid-characters': 'Referral codes may only use letters and numbers.',
  'referral-reserved': 'That referral code is reserved. Please choose another.',
  'referral-blocked-term': 'That referral code is not allowed. Please choose another.',
  'referral-taken': 'That referral code is already claimed. Please choose another.',
  'referral-cooldown':
    'Your referral code was changed recently. It can change again in a few weeks.',
  'referral-unchanged': 'That is already your referral code.',
  'referral-invalid': 'That referral code is not valid.',
  'referral-missing': 'Your referral code has not been created yet.',
  'referral-generation-failed': 'We could not generate a referral code. Please try again.',
};

export function accountMessage(code: string): string {
  return MESSAGES[code] ?? 'Something went wrong. Please try again.';
}
