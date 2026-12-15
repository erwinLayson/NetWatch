import { deriveMw301rSessionId } from './mw301r.crypto.js';
import { parseAuthChallenge, splitMerErrorAndData } from './mw301r.parser.js';
import {
  MW301R_CLIENT_STATE,
  MW301R_HTTP_CODE,
  type Mw301rTransport,
} from './mw301r.types.js';

export class Mw301rAuthError extends Error {
  constructor(
    message: string,
    public readonly code:
      | 'AUTH_CHALLENGE_FAILED'
      | 'CLIENT_FULL'
      | 'CLIENT_LOCKED'
      | 'INVALID_PASSWORD'
      | 'AUTH_FAILED'
  ) {
    super(message);
    this.name = 'Mw301rAuthError';
  }
}

/**
 * Performs the verified MW301R challenge-response authentication sequence without
 * logging passwords or session tokens.
 */
export async function authenticateMw301rSession(
  transport: Mw301rTransport,
  baseUrl: string,
  password: string
): Promise<string> {
  const headers = {
    'Content-Type': 'text/plain;charset=UTF-8',
    Referer: `${baseUrl}/`,
  };

  // 1. Fetch fresh dynamic challenge tuple via code=2&asyn=1
  const challengeRes = await transport.post(
    `${baseUrl}/?code=${MW301R_HTTP_CODE.READ}&asyn=1`,
    '',
    headers
  );

  const challengeSplit = splitMerErrorAndData(challengeRes.text);
  const challenge = parseAuthChallenge(challengeSplit.data);
  if (!challenge) {
    throw new Mw301rAuthError(
      'Unable to parse MW301R authentication challenge response.',
      'AUTH_CHALLENGE_FAILED'
    );
  }

  if (challenge.clientState === MW301R_CLIENT_STATE.FULL) {
    throw new Mw301rAuthError(
      'MW301R rejected login because another admin session is currently active (HTTP_CLIENT_FULL).',
      'CLIENT_FULL'
    );
  }
  if (challenge.clientState === MW301R_CLIENT_STATE.LOCKED) {
    throw new Mw301rAuthError(
      'MW301R web administration is temporarily locked due to failed login attempts.',
      'CLIENT_LOCKED'
    );
  }

  // 2. Compute ephemeral session token from password + challenge tuple
  const sessionId = deriveMw301rSessionId(password, challenge.key1, challenge.key2);
  const authRes = await transport.post(
    `${baseUrl}/?code=${MW301R_HTTP_CODE.AUTH}&asyn=0&id=${encodeURIComponent(sessionId)}`,
    '',
    headers
  );

  const authSplit = splitMerErrorAndData(authRes.text);
  if (authRes.status === 200 && authSplit.errorCode === 0) {
    return sessionId;
  }

  const retryChallenge = parseAuthChallenge(authSplit.data);
  if (retryChallenge?.clientState === MW301R_CLIENT_STATE.LOCKED) {
    throw new Mw301rAuthError(
      'MW301R locked admin access after repeated invalid login attempts.',
      'CLIENT_LOCKED'
    );
  }
  if (
    retryChallenge?.clientState === MW301R_CLIENT_STATE.PASSWORD_ERROR ||
    retryChallenge?.clientState === MW301R_CLIENT_STATE.INVALID ||
    authRes.status === 401
  ) {
    throw new Mw301rAuthError(
      'MW301R authentication rejected: invalid router administrator password.',
      'INVALID_PASSWORD'
    );
  }

  throw new Mw301rAuthError(
    `MW301R authentication failed with HTTP ${authRes.status}.`,
    'AUTH_FAILED'
  );
}

/**
 * Releases the MW301R admin session slot cleanly to avoid HTTP_CLIENT_FULL lockouts.
 */
export async function logoutMw301rSession(
  transport: Mw301rTransport,
  baseUrl: string,
  sessionId: string
): Promise<void> {
  try {
    await transport.post(
      `${baseUrl}/?code=${MW301R_HTTP_CODE.LOGOUT}&asyn=0&id=${encodeURIComponent(sessionId)}`,
      '',
      {
        'Content-Type': 'text/plain;charset=UTF-8',
        Referer: `${baseUrl}/`,
      }
    );
  } catch {
    // Best-effort session release; do not mask caller results or leak token details
  }
}
