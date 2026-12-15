import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface MetricSampleRow {
  id: number;
  target: string;
  targetType: 'gateway' | 'external_dns' | 'external_http';
  latencyMs: number | null;
  packetLossPercent: number;
  isReachable: boolean;
  measurementSource: string;
  measuredAt: string;
}

interface LatencyHistoryChartProps {
  series: MetricSampleRow[];
}

export function LatencyHistoryChart({ series }: LatencyHistoryChartProps) {
  // Bucket by timestamp (rounded to 10s) so gateway & external appear on the same time axis
  const bucketMap = new Map<
    string,
    { time: string; gatewayMs: number | null; externalMs: number | null }
  >();

  for (const row of series) {
    const ts = row.measuredAt.slice(0, 19);
    const label = new Date(row.measuredAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const existing = bucketMap.get(ts) ?? { time: label, gatewayMs: null, externalMs: null };
    if (row.targetType === 'gateway') {
      existing.gatewayMs = row.latencyMs;
    } else if (row.latencyMs !== null) {
      existing.externalMs =
        existing.externalMs === null
          ? row.latencyMs
          : Number(((existing.externalMs + row.latencyMs) / 2).toFixed(2));
    }
    bucketMap.set(ts, existing);
  }

  const chartData = Array.from(bucketMap.values());

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Gateway vs. External Internet Latency (ms)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Separates local WiFi/router hop latency from external internet targets.
        </p>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 5, right: 16, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
            <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={24} />
            <YAxis tick={{ fontSize: 11 }} unit=" ms" />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Line
              type="monotone"
              dataKey="gatewayMs"
              name="Local Gateway"
              stroke="#0ea5e9"
              strokeWidth={2}
              dot={false}
              connectNulls
            />
            <Line
              type="monotone"
              dataKey="externalMs"
              name="External Internet"
              stroke="#10b981"
              strokeWidth={2}
              dot={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
