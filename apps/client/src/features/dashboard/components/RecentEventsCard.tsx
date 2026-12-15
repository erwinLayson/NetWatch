import type { NetworkEventRecord } from '@netwatch/shared';

interface RecentEventsCardProps {
  events: NetworkEventRecord[];
}

export function RecentEventsCard({ events }: RecentEventsCardProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
        Recent Network Events
      </h2>
      {events.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No network events recorded yet. Start the Windows monitoring agent to begin collecting
          telemetry.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {events.map((ev) => (
            <li key={ev.id} className="flex items-start justify-between gap-3 py-2.5">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">{ev.title}</p>
                {ev.description ? (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {ev.description}
                  </p>
                ) : null}
              </div>
              <span className="shrink-0 text-[11px] text-slate-400">
                {new Date(ev.createdAt).toLocaleTimeString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
