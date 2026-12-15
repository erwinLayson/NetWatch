import type { UserRole } from '../constants/user.constants.js';

export interface UserProfile {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokenPayload {
  sub: number;
  email: string;
  role: UserRole;
}
