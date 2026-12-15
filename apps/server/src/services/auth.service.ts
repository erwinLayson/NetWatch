import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import type { UserProfile } from '@netwatch/shared';
import { env } from '../config/env.js';
import { db } from '../db/index.js';
import { auditLogs, users } from '../db/schema/index.js';
import { AppError } from '../middlewares/errorHandler.js';

export async function loginUser(email: string, password: string, ipAddress?: string) {
  const user = await db.select().from(users).where(eq(users.email, email)).get();

  if (!user || !user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const now = new Date().toISOString();
  db.transaction((tx) => {
    tx.update(users).set({ lastLoginAt: now, updatedAt: now }).where(eq(users.id, user.id)).run();
    tx.insert(auditLogs)
      .values({
        userId: user.id,
        action: 'auth.login',
        resourceType: 'user',
        resourceId: String(user.id),
        outcome: 'success',
        ipAddress: ipAddress ?? null,
      })
      .run();
  });

  const token = jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );

  const profile: UserProfile = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: now,
  };

  return { token, user: profile };
}

export async function getUserProfile(userId: number): Promise<UserProfile> {
  const user = await db.select().from(users).where(eq(users.id, userId)).get();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User account not found');
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
