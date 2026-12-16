import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AndroidAppRelease } from '@netwatch/shared';
import {
  AppError,
} from '../middlewares/errorHandler.js';
import {
  AppReleaseService,
  type AppReleaseServiceOptions,
} from '../services/appRelease.service.js';

function asyncRoute(
  handler: (req: Request, res: Response) => void | Promise<void>
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

function parseVersionCodeParam(rawParam: string | string[]): number {
  const raw = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  if (!raw || !/^\d+$/.test(raw)) {
    throw new AppError(400, 'INVALID_VERSION_CODE', 'versionCode must be a positive integer.');
  }
  const versionCode = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    throw new AppError(400, 'INVALID_VERSION_CODE', 'versionCode must be a positive integer.');
  }
  return versionCode;
}

export function createAppUpdatesRouter(options: AppReleaseServiceOptions): Router {
  const router = Router();
  const service = new AppReleaseService(options);

  router.get(
    '/android/latest',
    asyncRoute((_req, res) => {
      const release: AndroidAppRelease = service.getLatestRelease();
      res.json({ success: true, data: release });
    })
  );

  router.get(
    '/android/download/:versionCode',
    asyncRoute((req, res) => {
      const versionCode = parseVersionCodeParam(req.params.versionCode);
      const release = service.loadRelease(versionCode);
      const apkPath = service.getApkPath(release);
      const downloadName = `netwatch-android-v${release.versionName}-${release.versionCode}.apk`;

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(apkPath, (error) => {
        if (error && !res.headersSent) {
          res.status(500).json({
            success: false,
            error: { code: 'APK_DELIVERY_FAILED', message: 'Unable to stream APK artifact.' },
          });
        }
      });
    })
  );

  return router;
}
