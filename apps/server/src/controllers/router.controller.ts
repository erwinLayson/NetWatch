import type { Request, Response, NextFunction } from 'express';
import {
  blockDeviceOnRouter,
  getRouterCapabilities,
  getRouterDevices,
  getRouterStatus,
  listDeviceRules,
  listRouterAuditLogs,
  probeRouter,
  unblockDeviceOnRouter,
  updateRouterConfiguration,
} from '../services/router.service.js';
import { discoverRouterGateway } from '../services/router-discovery.service.js';
import { connectToRouter, forgetRouterCredentials } from '../services/router-connection.service.js';

export async function routerStatusController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getRouterStatus();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function discoverGatewayController(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await discoverRouterGateway(req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function connectRouterController(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await connectToRouter(req.body, req.ip);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function forgetRouterCredentialsController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await forgetRouterCredentials(req.ip);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function routerProbeController(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await probeRouter(req.ip);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateRouterConfigController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await updateRouterConfiguration(req.body, req.ip);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function routerCapabilitiesController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getRouterCapabilities();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function routerDevicesController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getRouterDevices();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function routerDiscoverController(_req: Request, res: Response) {
  res.json({
    success: true,
    data: {
      triggered: false,
      message: 'Router-native discovery is unavailable for the current adapter; agent LAN discovery is active.',
    },
  });
}

export async function blockDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const result = await blockDeviceOnRouter(id, req.ip);
    res.status(result.supported ? 200 : 501).json({ success: result.success, data: result });
  } catch (err) {
    next(err);
  }
}

export async function unblockDeviceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const result = await unblockDeviceOnRouter(id, req.ip);
    res.status(result.supported ? 200 : 501).json({ success: result.success, data: result });
  } catch (err) {
    next(err);
  }
}

export async function routerAuditLogsController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await listRouterAuditLogs();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function routerRulesController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await listDeviceRules();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
