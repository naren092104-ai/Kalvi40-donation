import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { createFirstAdminUser, getAdminUserByEmail, hasAnyAdminUser } from './db.ts';
import { isValidEmail } from './validation.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface AdminSessionPayload {
  email: string;
  role: 'super_admin' | 'admin';
  exp: number;
}

export function signAdminToken(payload: AdminSessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyAdminToken(token: string): AdminSessionPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const data = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AdminSessionPayload;
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedAdminRequest extends Request {
  admin?: AdminSessionPayload;
}

export function requireAdmin(
  req: AuthenticatedAdminRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyAdminToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.admin = payload;
  next();
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim());
}

export async function getAdminAuthStatus(): Promise<{
  envConfigured: boolean;
  needsInitialSetup: boolean;
}> {
  if (isEnvAdminConfigured()) {
    return { envConfigured: true, needsInitialSetup: false };
  }
  const hasAdmin = await hasAnyAdminUser();
  return { envConfigured: false, needsInitialSetup: !hasAdmin };
}

export async function authenticateAdmin(
  emailInput: string,
  passwordInput: string
): Promise<{ token: string; email: string; role: 'super_admin' | 'admin' } | null> {
  const email = emailInput.trim().toLowerCase();
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  if (envPassword) {
    const emailMatches = envEmail ? email === envEmail : isValidEmail(email);
    const pwdBuf = Buffer.from(passwordInput, 'utf8');
    const envBuf = Buffer.from(envPassword, 'utf8');
    const pwdMatches =
      pwdBuf.length === envBuf.length && crypto.timingSafeEqual(pwdBuf, envBuf);
    if (emailMatches && pwdMatches) {
      const payload: AdminSessionPayload = {
        email,
        role: 'super_admin',
        exp: Date.now() + 12 * 60 * 60 * 1000,
      };
      return { token: signAdminToken(payload), email, role: 'super_admin' };
    }
    return null;
  }

  const admin = await getAdminUserByEmail(email);
  if (!admin) return null;
  if (!verifyPassword(passwordInput, admin.password_hash)) return null;

  const payload: AdminSessionPayload = {
    email: admin.email,
    role: admin.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { token: signAdminToken(payload), email: admin.email, role: admin.role };
}

export async function claimInitialAdmin(
  emailInput: string,
  passwordInput: string
): Promise<{ token: string; email: string; role: 'super_admin' | 'admin' }> {
  if (isEnvAdminConfigured()) {
    throw new Error('Admin credentials are managed via environment variables.');
  }
  const email = emailInput.trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw new Error('Please provide a valid admin email address.');
  }
  if (passwordInput.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const password_hash = hashPassword(passwordInput);
  const created = await createFirstAdminUser({ email, password_hash });
  const payload: AdminSessionPayload = {
    email: created.email,
    role: created.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  return { token: signAdminToken(payload), email: created.email, role: created.role };
}
