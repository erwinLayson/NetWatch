import type { Request, Response, NextFunction } from 'express';
import {
  getDeviceById,
  getDeviceHistory,
  getDeviceMetrics,
  listDevices,
  setDeviceTrust,
  updateDevice,
} from '../services/device.service.js';

export async function listDevicesController(req: Request, res: Response, next: NextFunction) {
  try {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : undefined;
    const data = await listDevices(filter);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await getDeviceById(id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await updateDevice(id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function deviceHistoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await getDeviceHistory(id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function deviceMetricsController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await getDeviceMetrics(id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function trustDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await setDeviceTrust(id, true);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function untrustDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = await setDeviceTrust(id, false);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
