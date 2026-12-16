import type { Request, Response, NextFunction } from 'express';
import { clearServerSessionStore } from '../session/sessionStore.js';
import { getBandwidthAnalytics } from '../services/bandwidth.service.js';
import { getMonitoringHistory } from '../services/monitoring.service.js';
import {
  getNetworkConfiguration,
  getNetworkOverview,
  updateNetworkConfiguration,
} from '../services/network.service.js';
import {
  detectWindowsLocalInterfacesFromServer,
  scanWindowsWifiFromServer,
} from '../services/windowsWifiFallback.service.js';

export async function overviewController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getNetworkOverview();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function statusController(_req: Request, res: Response, next: NextFunction) {
  try {
    const overview = await getNetworkOverview();
    res.json({
      success: true,
      data: {
        internetConnected: overview.internetConnected,
        routerReachable: overview.routerStatus?.isReachable ?? false,
        agentConnected: overview.agentConnected,
        averageLatencyMs: overview.averageLatencyMs,
        packetLossPercent: overview.packetLossPercent,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function configurationController(_req: Request, res: Response, next: NextFunction) {
  try {
    const config = await getNetworkConfiguration();
    res.json({ success: true, data: config ?? null });
  } catch (err) {
    next(err);
  }
}

export async function updateConfigurationController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const config = await updateNetworkConfiguration(req.body);
    res.json({ success: true, data: config });
  } catch (err) {
    next(err);
  }
}

export async function metricsController(req: Request, res: Response, next: NextFunction) {
  try {
    const minutesParam = Number(req.query.minutes);
    const hoursParam = Number(req.query.hours);
    const rangeMinutes =
      Number.isFinite(minutesParam) && minutesParam > 0
        ? minutesParam
        : Number.isFinite(hoursParam) && hoursParam > 0
          ? hoursParam * 60
          : 60;
    const data = await getMonitoringHistory(rangeMinutes);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function uptimeController(_req: Request, res: Response, next: NextFunction) {
  try {
    const overview = await getNetworkOverview();
    res.json({
      success: true,
      data: {
        uptimePercent24h: overview.uptimePercent24h,
        internetConnected: overview.internetConnected,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function bandwidthController(req: Request, res: Response, next: NextFunction) {
  try {
    const minutesParam = Number(req.query.minutes);
    const rangeMinutes = Number.isFinite(minutesParam) && minutesParam > 0 ? minutesParam : 1440;
    const data = await getBandwidthAnalytics(rangeMinutes);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function wifiScanController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await scanWindowsWifiFromServer();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function localInterfacesController(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await detectWindowsLocalInterfacesFromServer();
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function clearSessionController(_req: Request, res: Response, next: NextFunction) {
  try {
    clearServerSessionStore({ preserveAgents: true });
    res.json({ success: true, data: { cleared: true } });
  } catch (err) {
    next(err);
  }
}
