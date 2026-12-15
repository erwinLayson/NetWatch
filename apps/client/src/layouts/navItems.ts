import {
  Activity,
  BarChart3,
  Bell,
  Laptop,
  LayoutDashboard,
  Settings,
  Shield,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export const SIDEBAR_NAV_ITEMS: NavItem[] = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/devices', label: 'Connected Devices', icon: Laptop },
  { to: '/monitoring', label: 'Network Monitoring', icon: Activity },
  { to: '/bandwidth', label: 'Bandwidth Analytics', icon: BarChart3 },
  { to: '/access-control', label: 'Access Control', icon: Shield },
  { to: '/events', label: 'Network Events', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];
