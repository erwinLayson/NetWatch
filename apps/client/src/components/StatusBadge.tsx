import type { ReactNode } from 'react';

interface StatusBadgeProps {
  variant: 'online' | 'offline' | 'warning' | 'neutral';
  children: ReactNode;
}

const VARIANT_CLASSES: Record<StatusBadgeProps['variant'], string> = {
  online:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  offline:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  warning:
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  neutral:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const DOT_CLASSES: Record<StatusBadgeProps['variant'], string> = {
  online: 'bg-emerald-500',
  offline: 'bg-rose-500',
  warning: 'bg-amber-500',
  neutral: 'bg-slate-400',
};

export function StatusBadge({ variant, children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${VARIANT_CLASSES[variant]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[variant]}`} />
      {children}
    </span>
  );
}
