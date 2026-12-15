import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  Laptop,
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { LiveAlertsBanner } from '../components/LiveAlertsBanner';
import { useSocket } from '../contexts/SocketContext';
import { useTheme } from '../contexts/ThemeContext';
import { useDesktopMenu } from '../hooks/useDesktopMenu';
import { SidebarNav } from './SidebarNav';

const MOBILE_BOTTOM_NAV = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/devices', label: 'Devices', icon: Laptop },
  { to: '/monitoring', label: 'Monitor', icon: Activity },
  { to: '/access-control', label: 'Access', icon: Shield },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function DashboardLayout() {
  useDesktopMenu();
  const { theme, toggleTheme } = useTheme();
  const { mode } = useSocket();
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawerDialogRef = useRef<HTMLDialogElement>(null);
  const drawerSheetRef = useRef<HTMLDivElement>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;

    if (mobileOpen) {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }, [mobileOpen]);

  return (
    <div className="flex h-screen supports-[height:100dvh]:h-dvh overflow-hidden bg-slate-50 dark:bg-slate-950">
      <aside className="hidden h-full w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <SidebarNav />
      </aside>

      <dialog
        ref={drawerDialogRef}
        id="mobile-nav-drawer"
        aria-label="Navigation menu"
        {...({ closedby: 'any' } as Record<string, string>)}
        onCancel={(event) => {
          event.preventDefault();
          setMobileOpen(false);
        }}
        onClose={() => setMobileOpen(false)}
        onPointerDown={(event) => {
          const sheet = drawerSheetRef.current;
          pressedOutsideRef.current = Boolean(sheet && !sheet.contains(event.target as Node));
        }}
        onPointerUp={(event) => {
          const sheet = drawerSheetRef.current;
          if (pressedOutsideRef.current && sheet && !sheet.contains(event.target as Node)) {
            setMobileOpen(false);
          }
          pressedOutsideRef.current = false;
        }}
        className="netwatch-sheet-dialog lg:hidden"
      >
        {mobileOpen ? (
          <div className="flex h-full w-full">
            <div
              ref={drawerSheetRef}
              className="flex h-full w-[min(19rem,84vw)] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <SidebarNav
                onNavigate={() => setMobileOpen(false)}
                onClose={() => setMobileOpen(false)}
              />
            </div>
          </div>
        ) : null}
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="safe-top-bar shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          <div className="flex h-12 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav-drawer"
                className="-ml-1.5 inline-flex shrink-0 items-center justify-center rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <span className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                NetWatch
              </span>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {mode === 'standalone' ? 'Standalone' : 'Server'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <NavLink
                to="/"
                aria-label="Switch active Wi-Fi or router"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Switch</span>
              </NavLink>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-3.5 py-3.5 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <LiveAlertsBanner />
            <Outlet />
          </div>
        </main>

        <nav
          data-mobile-nav="true"
          aria-label="Mobile navigation"
          className="safe-bottom-bar flex shrink-0 items-center justify-around border-t border-slate-200 bg-white pt-1 dark:border-slate-800 dark:bg-slate-900 lg:hidden"
        >
          {MOBILE_BOTTOM_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 ${isActive ? 'stroke-[2.25]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
