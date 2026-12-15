import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface BandwidthPoint {
  measuredAt: string;
  rxRateBps: number | null;
  txRateBps: number | null;
}

interface BandwidthChartProps {
  series: BandwidthPoint[];
}

export function BandwidthChart({ series }: BandwidthChartProps) {
  const chartData = series.map((pt) => ({
    time: new Date(pt.measuredAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    downloadMbps:
      pt.rxRateBps !== null ? Number((pt.rxRateBps / 1_000_000).toFixed(3)) : null,
    uploadMbps:
      pt.txRateBps !== null ? Number((pt.txRateBps / 1_000_000).toFixed(3)) : null,
  }));

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Transfer Rate History (Mbps)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Calculated from monotonic interface byte counter deltas.
        </p>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 5, right: 16, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
            <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={24} />
            <YAxis tick={{ fontSize: 11 }} unit=" Mbps" />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Area
              type="monotone"
              dataKey="downloadMbps"
              name="Download (Mbps)"
              stroke="#0ea5e9"
              fill="#0ea5e9"
              fillOpacity={0.15}
              strokeWidth={2}
              connectNulls
            />
            <Area
              type="monotone"
              dataKey="uploadMbps"
              name="Upload (Mbps)"
              stroke="#8b5cf6"
              fill="#8b5cf6"
              fillOpacity={0.12}
              strokeWidth={2}
              connectNulls
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
