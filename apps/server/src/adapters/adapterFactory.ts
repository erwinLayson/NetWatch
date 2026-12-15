import type { RouterAdapter } from './routerAdapter.interface.js';
import { GenericRouterAdapter } from './genericRouter.adapter.js';
import { GenericSnmpAdapter } from './genericSnmp.adapter.js';
import { MercusysAdapter } from './mercusys.adapter.js';
import { MercusysMW301RAdapter } from './mercusys-mw301r/mercusysMW301R.adapter.js';
import type { Mw301rCredentials } from './mercusys-mw301r/mw301r.types.js';
import { UnsupportedRouterAdapter } from './unsupportedRouter.adapter.js';

export function createRouterAdapter(
  routerRow: {
    id: number;
    name: string;
    brand: string | null;
    model: string | null;
    firmwareVersion?: string | null;
    ipAddress: string;
    macAddress: string | null;
    adapterType: string;
    httpPort: number | null;
    httpsPort: number | null;
  },
  credentials?: Mw301rCredentials | null
): RouterAdapter {
  switch (routerRow.adapterType) {
    case 'generic':
      return new GenericRouterAdapter(routerRow);
    case 'snmp':
      return new GenericSnmpAdapter(routerRow);
    case 'mercusys':
      return new MercusysAdapter(routerRow);
    case 'mercusys-mw301r':
      return new MercusysMW301RAdapter({ ...routerRow, credentials });
    default:
      return new UnsupportedRouterAdapter(routerRow);
  }
}
