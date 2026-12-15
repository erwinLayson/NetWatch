import type {
  EventSeverity,
  NetworkEventType,
} from '../constants/event.constants.js';

export interface NetworkEventRecord {
  id: number;
  eventType: NetworkEventType;
  severity: EventSeverity;
  title: string;
  description: string | null;
  deviceId: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}
