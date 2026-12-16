import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { ArrowLeftRight, Moon, Sun, Wifi, X } from 'lucide-react';
import { useSocket } from '../contexts/SocketContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  loadSavedWorkspaceConnection,
  subscribeWorkspaceConnection,
} from '../services/router-connection';
import { SIDEBAR_NAV_ITEMS } from './navItems';

interface SidebarNavProps {
  onNavigate?: () => void;
  onClose?: () => void;
}

export function SidebarNav({ onNavigate, onClose }: SidebarNavProps) {
  const { isConnected, mode } = useSocket();
  const { theme, toggleTheme } = useTheme();
  const [activeConnection, setActiveConnection] = useState(() => loadSavedWorkspaceConnection());

  useEffect(() => {
    return subscribeWorkspaceConnection(() => {
      setActiveConnection(loadSavedWorkspaceConnection());
    });
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 ${
          onClose ? 'safe-top-bar min-h-12 py-2' : 'h-14 px-4'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
            <Wifi className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-sm font-semibold tracking-tight">NetWatch</span>
            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
              {mode === 'standalone' ? 'Standalone Mobile / LAN' : 'LAN & WiFi Monitor'}
            </span>
          </div>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="shrink-0 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
              {activeConnection?.ssid || 'Local WiFi LAN'}
            </p>
            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {activeConnection?.ipAddress || 'No router selected'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Switch WiFi / Router</span>
        </NavLink>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary">
        {SIDEBAR_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="safe-bottom-bar shrink-0 border-t border-slate-200 px-3 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-slate-400'}`}
          />
          <span className="truncate">
            {mode === 'standalone'
              ? 'Standalone engine active'
              : isConnected
                ? 'Live updates connected'
                : 'Live updates reconnecting'}
          </span>
        </div>
      </div>
    </div>
  );
}
