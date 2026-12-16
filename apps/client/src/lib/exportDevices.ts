import type { NetworkDevice } from '@netwatch/shared';

function escapeCsvCell(value: string | null | undefined): string {
  const text = value ?? '';
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function serializeDevicesToCsv(devices: NetworkDevice[]): string {
  const headers = [
    'Name',
    'Custom Name',
    'Hostname',
    'IP Address',
    'MAC Address',
    'Manufacturer',
    'Model',
    'Device Type',
    'Status',
    'Trusted',
    'Blocked',
    'Discovery Method',
    'First Seen',
    'Last Seen',
  ];

  const rows = devices.map((d) => [
    d.customName || d.hostname || d.currentIp || 'Unknown Device',
    d.customName,
    d.hostname,
    d.currentIp,
    d.macAddress,
    d.manufacturer,
    d.model ?? null,
    d.deviceType,
    d.status,
    String(d.isTrusted),
    String(d.isBlocked),
    d.discoveryMethod,
    d.firstSeenAt,
    d.lastSeenAt,
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
