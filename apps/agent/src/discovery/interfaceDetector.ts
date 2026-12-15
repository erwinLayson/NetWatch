import si from 'systeminformation';
import { VIRTUAL_NAME_PATTERNS } from '../config/interfacePatterns.js';
import type { DetectedInterface, RawNetworkInterface } from '../types/index.js';
import { ipAndMaskToCidr } from '../utils/subnet.utils.js';

export function selectActivePhysicalInterface(
  interfaces: RawNetworkInterface[],
  defaultGateway: string | null,
  preferredName?: string
): DetectedInterface | null {
  const active = interfaces.filter((iface) => {
    if (iface.operstate !== 'up') return false;
    if (!iface.ip4 || iface.ip4.startsWith('127.') || iface.ip4.startsWith('169.254.')) {
      return false;
    }
    if (preferredName && iface.iface.toLowerCase() === preferredName.toLowerCase()) {
      return true;
    }
    if (iface.virtual) return false;
    const combinedName = `${iface.iface} ${iface.ifaceName}`;
    if (VIRTUAL_NAME_PATTERNS.some((pattern) => pattern.test(combinedName))) {
      return false;
    }
    return true;
  });

  if (active.length === 0) return null;

  const sorted = [...active].sort((a, b) => {
    if (preferredName) {
      const aPref = a.iface.toLowerCase() === preferredName.toLowerCase() ? 1 : 0;
      const bPref = b.iface.toLowerCase() === preferredName.toLowerCase() ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
    }

    const aWifi = /wi-?fi|wireless/i.test(`${a.iface} ${a.type}`) ? 1 : 0;
    const bWifi = /wi-?fi|wireless/i.test(`${b.iface} ${b.type}`) ? 1 : 0;
    if (aWifi !== bWifi) return bWifi - aWifi;

    const aDef = a.default ? 1 : 0;
    const bDef = b.default ? 1 : 0;
    return bDef - aDef;
  });

  const chosen = sorted[0];
  return {
    name: chosen.ifaceName || chosen.iface,
    iface: chosen.iface,
    type: chosen.type,
    ip4: chosen.ip4,
    ip4subnet: chosen.ip4subnet,
    mac: chosen.mac,
    operstate: chosen.operstate,
    virtual: chosen.virtual,
    defaultGateway,
    subnetCidr: ipAndMaskToCidr(chosen.ip4, chosen.ip4subnet),
  };
}

export async function detectActiveInterface(
  preferredName?: string
): Promise<DetectedInterface | null> {
  const [interfaces, gateway] = await Promise.all([
    si.networkInterfaces(),
    si.networkGatewayDefault(),
  ]);

  const list = Array.isArray(interfaces) ? interfaces : [interfaces];
  return selectActivePhysicalInterface(
    list as RawNetworkInterface[],
    gateway || null,
    preferredName
  );
}
