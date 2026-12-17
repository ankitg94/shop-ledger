import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'shopledger_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SECURITY_MAX_ATTEMPTS = 5;
export const SECURITY_LOCKOUT_MS = 15 * 60 * 1000;

export interface AuthUser {
  id: string;
  username: string;
  role: string;
  securityQuestion?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function normalizeSecurityAnswer(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function validateSecurityPair(
  question: string,
  answer: string,
): { question: string; normalizedAnswer: string } {
  const cleanQ = question.trim();
  const cleanA = normalizeSecurityAnswer(answer);
  if (cleanQ.length < 5) {
    throw new Error('Please choose or enter a valid security question.');
  }
  if (cleanA.length < 2) {
    throw new Error('Security answer must be at least 2 characters.');
  }
  return { question: cleanQ, normalizedAnswer: cleanA };
}

export function validateNewPin(password: string): void {
  if (password.length < 4) {
    throw new Error('Password / PIN must be at least 4 characters.');
  }
}

export function parseCookieHeader(
  cookieHeader: string | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return undefined;
}
