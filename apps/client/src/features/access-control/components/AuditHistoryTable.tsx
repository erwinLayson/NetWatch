import type { AuditLogRecord } from '@netwatch/shared';
import { StatusBadge } from '../../../components/StatusBadge';

interface AuditHistoryTableProps {
  logs: AuditLogRecord[];
}

export function AuditHistoryTable({ logs }: AuditHistoryTableProps) {
  const mapOutcome = (outcome: AuditLogRecord['outcome']) => {
    if (outcome === 'success') return 'online' as const;
    if (outcome === 'unsupported') return 'warning' as const;
    return 'offline' as const;
  };

  return (
    <section
      tabIndex={0}
      role="region"
      aria-label="Management and router audit history"
      className="responsive-table-wrapper rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Management &amp; Router Audit History
        </h2>
      </div>
      {logs.length === 0 ? (
        <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No router management or probe operations recorded yet.
        </p>
      ) : (
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              <th className="px-4 py-2.5">Outcome</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Details</th>
              <th className="px-4 py-2.5">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((log) => (
              <tr key={log.id}>
                <th scope="row" className="px-4 py-2.5 font-normal">
                  <StatusBadge variant={mapOutcome(log.outcome)}>{log.outcome}</StatusBadge>
                </th>
                <td data-label="Action" className="px-4 py-2.5 font-mono text-xs">
                  {log.action}
                </td>
                <td
                  data-label="Details"
                  className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400"
                >
                  {typeof log.details?.message === 'string'
                    ? log.details.message
                    : log.details
                      ? JSON.stringify(log.details)
                      : '—'}
                </td>
                <td
                  data-label="Timestamp"
                  className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400"
                >
                  {new Date(log.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
