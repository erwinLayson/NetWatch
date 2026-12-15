import type { Request, Response, NextFunction } from 'express';
import { getUserProfile, loginUser } from '../services/auth.service.js';

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const result = await loginUser(email, password, req.ip);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function logoutController(_req: Request, res: Response) {
  res.json({ success: true, data: { loggedOut: true } });
}

export async function meController(req: Request, res: Response, next: NextFunction) {
  try {
    const profile = await getUserProfile(req.user!.sub);
    res.json({ success: true, data: profile });
  } catch (err) {
    next(err);
  }
}
