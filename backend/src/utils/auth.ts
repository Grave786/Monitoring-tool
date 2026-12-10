import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { UserRole } from '../config/roles.js';

export interface TokenPayload {
  userId: string;
  organisationId: string | null;
  role: UserRole;
  email: string;
}

export function generateTokenPair(payload: TokenPayload) {
  const accessToken = jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: '2h',
  });

  const refreshToken = jwt.sign({ userId: payload.userId, organisationId: payload.organisationId }, env.JWT_REFRESH_SECRET, {
    expiresIn: '7d',
  });

  return { accessToken, refreshToken, expiresInSeconds: 7200 };
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
}

export function verifyRefreshToken(token: string): { userId: string; organisationId: string | null } {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as { userId: string; organisationId: string | null };
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, 10);
}

export function generateSecureDeviceToken(): string {
  return `dev_${crypto.randomBytes(24).toString('hex')}`;
}

export function generatePairingCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}
