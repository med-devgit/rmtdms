import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Breadcrumb, BreadcrumbItem } from '../common/Breadcrumb';
import { Badge } from '../common/Badge';
import {
  Search,
  Bell,
  User as UserIcon,
  LogOut,
  Shield,
  Menu,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { ActivityLog } from '../../types';
import { storage } from '../../services/storage';
import { formatDateTime } from '../../lib/utils';

export interface HeaderProps {
  breadcrumbItems: BreadcrumbItem[];
  onOpenCommandPalette: () => void;
  onToggleMobileMenu: () => void;
  onOpenProfile: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  breadcrumbItems,
  onOpenCommandPalette,
  onToggleMobileMenu,
  onOpenProfile,
}) => {
  const { user, logout } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [recentLogs, setRecentLogs] = useState<ActivityLog[]>([]);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const notifMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
      if (notifMenuRef.current && !notifMenuRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleOpenNotifications = () => {
    setRecentLogs(storage.getLogs().slice(0, 6));
    setShowNotifications(!showNotifications);
  };

  return (
    <header className="h-14 border-b border-neutral-200/80 bg-white px-4 flex items-center justify-between gap-4 sticky top-0 z-20">
      {/* Left: Mobile Toggle & Breadcrumb */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileMenu}
          className="lg:hidden p-1 text-neutral-500 hover:text-neutral-900 rounded-md"
          aria-label="Open navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Breadcrumb items={breadcrumbItems} />
      </div>

      {/* Right: Quick Search, Notifications, Role Badge & User Avatar */}
      <div className="flex items-center gap-2.5">
        {/* Quick Search Palette Button */}
        <button
          onClick={onOpenCommandPalette}
          className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-neutral-200 bg-neutral-50/70 text-xs text-neutral-400 hover:text-neutral-700 hover:border-neutral-300 transition-colors"
          title="Search or execute command (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="text-neutral-500">Quick search...</span>
          <kbd className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-neutral-200 text-neutral-400">
            ⌘K
          </kbd>
        </button>

        {/* Notifications Popover */}
        <div className="relative" ref={notifMenuRef}>
          <button
            onClick={handleOpenNotifications}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-md transition-colors relative"
            title="Activity Notifications"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-neutral-900" />
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-1 w-80 bg-white rounded-lg border border-neutral-200 shadow-xl py-2 z-40">
              <div className="px-3 py-1.5 border-b border-neutral-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-900">Audit & Activity Log</span>
                <span className="text-[10px] text-neutral-400">Live feed</span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100">
                {recentLogs.length === 0 ? (
                  <div className="p-4 text-center text-xs text-neutral-400">No recent activity</div>
                ) : (
                  recentLogs.map((log) => (
                    <div key={log.id} className="p-3 hover:bg-neutral-50 text-xs">
                      <div className="flex items-center justify-between text-[11px] text-neutral-400">
                        <span className="font-medium text-neutral-700">{log.user}</span>
                        <span>{formatDateTime(log.timestamp)}</span>
                      </div>
                      <p className="font-medium text-neutral-900 mt-0.5">{log.action}</p>
                      <p className="text-[11px] text-neutral-500 truncate mt-0.5">{log.target}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Menu */}
        <div className="relative" ref={userMenuRef}>
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 p-1 rounded-md hover:bg-neutral-100 transition-colors"
          >
            <div className="w-7 h-7 rounded-full bg-neutral-900 text-white flex items-center justify-center font-semibold text-xs shrink-0">
              {user?.name ? user.name.charAt(0) : 'U'}
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-1 w-64 bg-white rounded-lg border border-neutral-200 shadow-xl py-1.5 z-40">
              <div className="px-3 py-2 border-b border-neutral-100">
                <p className="text-xs font-semibold text-neutral-900">{user?.name}</p>
                <p className="text-[11px] text-neutral-500 truncate">@{user?.username || user?.email}</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <Badge
                    variant={user?.role === 'superadmin' ? 'error' : user?.role === 'admin' ? 'info' : 'neutral'}
                    size="sm"
                  >
                    Role: {user?.role?.toUpperCase()}
                  </Badge>
                  <span className="text-[10px] text-neutral-400">{user?.department}</span>
                </div>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  onClick={() => {
                    onOpenProfile();
                    setShowUserMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-xs text-left text-neutral-700 hover:bg-neutral-50 flex items-center gap-2"
                >
                  <UserIcon className="w-3.5 h-3.5 text-neutral-400" />
                  <span>My Profile & Preferences</span>
                </button>
              </div>

              <div className="border-t border-neutral-100 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setShowUserMenu(false);
                  }}
                  className="w-full px-3 py-1.5 text-xs text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
