import { X, AlertTriangle, Info } from 'lucide-react';
import { useSocket } from '../contexts/SocketContext';

export function LiveAlertsBanner() {
  const { alerts, dismissAlert } = useSocket();

  if (alerts.length === 0) return null;

  return (
    <div className="mb-4 space-y-2" aria-live="polite">
      {alerts.slice(0, 2).map((alert) => {
        const isCritical = alert.severity === 'critical';
        const isWarning = alert.severity === 'warning';
        const style = isCritical
          ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
          : isWarning
            ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
            : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200';

        return (
          <div
            key={alert.id}
            className={`flex items-center justify-between gap-3 rounded-md border px-3.5 py-2 text-xs ${style}`}
          >
            <div className="flex items-center gap-2">
              {isCritical || isWarning ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Info className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="font-medium">{alert.title}</span>
              <span className="opacity-70">
                {new Date(alert.timestamp).toLocaleTimeString()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => dismissAlert(alert.id)}
              aria-label="Dismiss alert"
              className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
