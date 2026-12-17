import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { generateId } from '../src/store/shopLogic.ts';

export const SESSION_COOKIE_NAME = 'shopledger_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SECURITY_MAX_ATTEMPTS = 5;
export const SECURITY_LOCKOUT_MS = 15 * 60 * 1000;

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface AuthUser {
  id: string;
  username: string;
  role: string;
  hasRecoveryCode?: boolean;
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

export function generateRecoveryCode(): string {
  const pick = (len: number) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
    }
    return out;
  };
  return `SL-${pick(4)}-${pick(4)}-${pick(4)}`;
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function matchesEnvResetCode(rawInput: string): boolean {
  const master = process.env.OWNER_RESET_CODE?.trim();
  if (!master || master.length < 6) return false;
  const a = crypto.createHash('sha256').update(rawInput.trim()).digest();
  const b = crypto.createHash('sha256').update(master).digest();
  return crypto.timingSafeEqual(a, b);
}

export function validateNewPin(password: string): void {
  if (password.length < 4) {
    throw new Error('Password / PIN must be at least 4 characters.');
  }
}

export function hasAnyOwnerAccount(db: DatabaseSync): boolean {
  const row = db.prepare('SELECT id FROM users LIMIT 1').get();
  return Boolean(row);
}

export function registerOwner(
  db: DatabaseSync,
  username: string,
  password: string,
  securityQuestion = '',
  securityAnswer = '',
): { user: AuthUser; recoveryCode: string } {
  if (hasAnyOwnerAccount(db)) {
    throw new Error('Owner account is already set up. Please sign in.');
  }
  const cleanUser = username.trim().toLowerCase();
  if (cleanUser.length < 3) {
    throw new Error('Username must be at least 3 characters.');
  }
  validateNewPin(password);

  let cleanQ: string | null = null;
  let answerHash: string | null = null;
  if (securityQuestion.trim() || securityAnswer.trim()) {
    const validated = validateSecurityPair(securityQuestion, securityAnswer);
    cleanQ = validated.question;
    answerHash = hashPassword(validated.normalizedAnswer);
  }

  const recoveryCode = generateRecoveryCode();
  const user: AuthUser = {
    id: generateId('usr'),
    username: cleanUser,
    role: 'owner',
    hasRecoveryCode: true,
    securityQuestion: cleanQ ?? undefined,
  };

  db.prepare(
    `INSERT INTO users (id, username, password_hash, recovery_code_hash, security_question, security_answer_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    user.id,
    user.username,
    hashPassword(password),
    hashPassword(recoveryCode),
    cleanQ,
    answerHash,
    user.role,
    new Date().toISOString(),
  );

  return { user, recoveryCode };
}

export function authenticateUser(
  db: DatabaseSync,
  username: string,
  password: string,
): AuthUser | null {
  const cleanUser = username.trim().toLowerCase();
  const row = db
    .prepare(
      'SELECT id, username, password_hash, recovery_code_hash, security_question, role FROM users WHERE username = ?',
    )
    .get(cleanUser) as
    | {
        id: string;
        username: string;
        password_hash: string;
        recovery_code_hash: string | null;
        security_question: string | null;
        role: string;
      }
    | undefined;

  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    hasRecoveryCode: Boolean(row.recovery_code_hash),
    securityQuestion: row.security_question ?? undefined,
  };
}

export function updateSecurityQuestionInDb(
  db: DatabaseSync,
  userId: string,
  securityQuestion: string,
  securityAnswer: string,
): string {
  const { question, normalizedAnswer } = validateSecurityPair(
    securityQuestion,
    securityAnswer,
  );
  const res = db
    .prepare(
      `UPDATE users
       SET security_question = ?, security_answer_hash = ?, security_attempts = 0, security_locked_until = NULL
       WHERE id = ?`,
    )
    .run(question, hashPassword(normalizedAnswer), userId);
  if (res.changes === 0) {
    throw new Error('User not found.');
  }
  return question;
}

export function getSecurityQuestionInDb(
  db: DatabaseSync,
  username: string,
): string {
  const cleanUser = username.trim().toLowerCase();
  const row = db
    .prepare('SELECT security_question FROM users WHERE username = ?')
    .get(cleanUser) as { security_question: string | null } | undefined;

  if (!row) {
    throw new Error('Owner username not found.');
  }
  if (!row.security_question) {
    throw new Error(
      'No security question is set for this account yet. Use the Recovery Code tab (or set OWNER_RESET_CODE on Render).',
    );
  }
  return row.security_question;
}

export function resetPinWithSecurityAnswerInDb(
  db: DatabaseSync,
  username: string,
  securityAnswer: string,
  newPassword: string,
): AuthUser {
  validateNewPin(newPassword);
  const cleanUser = username.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, username, role, recovery_code_hash, security_question,
              security_answer_hash, security_attempts, security_locked_until
       FROM users WHERE username = ?`,
    )
    .get(cleanUser) as
    | {
        id: string;
        username: string;
        role: string;
        recovery_code_hash: string | null;
        security_question: string | null;
        security_answer_hash: string | null;
        security_attempts: number;
        security_locked_until: string | null;
      }
    | undefined;

  if (!row || !row.security_question || !row.security_answer_hash) {
    throw new Error(
      'No security question is set for this account. Use Recovery Code instead.',
    );
  }

  const now = Date.now();
  if (row.security_locked_until) {
    const lockedUntil = new Date(row.security_locked_until).getTime();
    if (lockedUntil > now) {
      const mins = Math.ceil((lockedUntil - now) / 60000);
      throw new Error(
        `Too many wrong answers. Try again in ${mins} minute(s) or use Recovery Code.`,
      );
    }
  }

  const normalized = normalizeSecurityAnswer(securityAnswer);
  if (!verifyPassword(normalized, row.security_answer_hash)) {
    const nextAttempts = (row.security_attempts ?? 0) + 1;
    if (nextAttempts >= SECURITY_MAX_ATTEMPTS) {
      const lockedUntil = new Date(now + SECURITY_LOCKOUT_MS).toISOString();
      db.prepare(
        'UPDATE users SET security_attempts = 0, security_locked_until = ? WHERE id = ?',
      ).run(lockedUntil, row.id);
      throw new Error(
        'Too many wrong answers. Security question locked for 15 minutes.',
      );
    }
    db.prepare('UPDATE users SET security_attempts = ? WHERE id = ?').run(
      nextAttempts,
      row.id,
    );
    throw new Error('Incorrect security answer.');
  }

  db.prepare(
    `UPDATE users
     SET password_hash = ?, security_attempts = 0, security_locked_until = NULL
     WHERE id = ?`,
  ).run(hashPassword(newPassword), row.id);

  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    hasRecoveryCode: Boolean(row.recovery_code_hash),
    securityQuestion: row.security_question,
  };
}

export function regenerateRecoveryCode(db: DatabaseSync, userId: string): string {
  const recoveryCode = generateRecoveryCode();
  const result = db
    .prepare('UPDATE users SET recovery_code_hash = ? WHERE id = ?')
    .run(hashPassword(recoveryCode), userId);
  if (result.changes === 0) {
    throw new Error('User not found.');
  }
  return recoveryCode;
}

export function changeUserPassword(
  db: DatabaseSync,
  userId: string,
  currentPassword: string,
  newPassword: string,
): void {
  validateNewPin(newPassword);
  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(userId) as { password_hash: string } | undefined;
  if (!row) {
    throw new Error('User not found.');
  }
  if (!verifyPassword(currentPassword, row.password_hash)) {
    throw new Error('Current PIN / password is incorrect.');
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    userId,
  );
}

export function resetPasswordWithRecovery(
  db: DatabaseSync,
  username: string,
  recoveryOrMasterCode: string,
  newPassword: string,
): { user: AuthUser; newRecoveryCode: string } {
  validateNewPin(newPassword);
  const cleanUser = username.trim().toLowerCase();
  const row = db
    .prepare(
      'SELECT id, username, recovery_code_hash, security_question, role FROM users WHERE username = ?',
    )
    .get(cleanUser) as
    | {
        id: string;
        username: string;
        recovery_code_hash: string | null;
        security_question: string | null;
        role: string;
      }
    | undefined;

  if (!row) {
    throw new Error('Invalid username or recovery code.');
  }

  const normalized = normalizeRecoveryCode(recoveryOrMasterCode);
  const matchesUserRecovery =
    Boolean(row.recovery_code_hash) &&
    verifyPassword(normalized, row.recovery_code_hash!);
  const matchesMaster = matchesEnvResetCode(recoveryOrMasterCode);

  if (!matchesUserRecovery && !matchesMaster) {
    throw new Error('Invalid username or recovery code.');
  }

  const newRecoveryCode = generateRecoveryCode();
  db.prepare(
    'UPDATE users SET password_hash = ?, recovery_code_hash = ? WHERE id = ?',
  ).run(hashPassword(newPassword), hashPassword(newRecoveryCode), row.id);

  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);

  return {
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      hasRecoveryCode: true,
      securityQuestion: row.security_question ?? undefined,
    },
    newRecoveryCode,
  };
}

export function createSession(db: DatabaseSync, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();

  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(
    new Date(now).toISOString(),
  );

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
  ).run(tokenHash, userId, expiresAt, new Date(now).toISOString());

  return rawToken;
}

export function getSessionUser(
  db: DatabaseSync,
  rawToken: string | undefined,
): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.role, u.recovery_code_hash, u.security_question, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        id: string;
        username: string;
        role: string;
        recovery_code_hash: string | null;
        security_question: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    hasRecoveryCode: Boolean(row.recovery_code_hash),
    securityQuestion: row.security_question ?? undefined,
  };
}

export function deleteSession(db: DatabaseSync, rawToken: string | undefined): void {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(
    hashToken(rawToken),
  );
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
