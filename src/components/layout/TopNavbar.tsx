import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../common/Badge';
import {
  LayoutDashboard,
  Settings,
  Search,
  Bell,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Layers,
  Database,
  BookOpen,
  GitBranch,
} from 'lucide-react';
import { ActivityLog } from '../../types';
import { storage } from '../../services/storage';
import { formatDateTime } from '../../lib/utils';

export interface TopNavbarProps {
  activePage: string;
  onNavigate: (page: string) => void;
  onOpenCommandPalette: () => void;
  onOpenProfile: () => void;
}

const productMenus = [
  {
    label: 'PRISM',
    icon: <Database className="w-3.5 h-3.5" />,
    items: [
      { id: 'prism-overview', label: 'Overview' },
      { id: 'prism-contact-database', label: 'Contact Database' },
      { id: 'prism-insights', label: 'Scores' },
      { id: 'prism-quiz-results', label: 'Quiz Results' },
      { id: 'prism-statistics', label: 'Statistics' },
    ],
  },
  {
    label: 'INTRO',
    icon: <BookOpen className="w-3.5 h-3.5" />,
    items: [
      { id: 'intro-overview', label: 'Overview' },
      { id: 'intro-contact-database', label: 'Contact Database' },
      { id: 'intro-scores', label: 'Scores' },
    ],
  },
  {
    label: 'PTS',
    icon: <GitBranch className="w-3.5 h-3.5" />,
    items: [
      { id: 'pts-action-plan-tracking', label: 'Action Plan Tracking' },
    ],
  },
];

export const TopNavbar: React.FC<TopNavbarProps> = ({
  activePage,
  onNavigate,
  onOpenCommandPalette,
  onOpenProfile,
}) => {
  const { user, logout } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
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

  const navItems = [
    {
      id: 'dashboard',
      label: 'Overview',
      icon: <LayoutDashboard className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-sm border-b border-[#E6E4DF]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 gap-4">
          {/* Left: Brand + Navigation Items */}
          <div className="flex items-center gap-6 lg:gap-8">
            <button
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2.5 text-[#161614] hover:opacity-85 transition-opacity cursor-pointer"
            >
              <div className="w-7 h-7 rounded-md bg-[#161614] text-white flex items-center justify-center">
                <Layers className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-bold text-sm tracking-[-0.02em] text-[#161614]">rmtDMS</span>
              </div>
            </button>

            <span className="hidden md:block h-4 w-px bg-[#E6E4DF]" aria-hidden="true" />

            {/* Desktop Navigation Links */}
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate(item.id)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#F4F3EF] text-[#161614] font-semibold'
                        : 'text-[#57554F] hover:text-[#161614] hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <span className={isActive ? 'text-[#161614]' : 'text-[#85827A]'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {productMenus.map((menu) => {
                const isMenuActive = menu.items.some((item) => item.id === activePage);
                return (
                  <div
                    key={menu.label}
                    className="relative group"
                    onMouseLeave={(event) => {
                      const nextTarget = event.relatedTarget as Node | null;
                      if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
                        (event.currentTarget.querySelector('[data-menu]') as HTMLElement | null)?.blur();
                      }
                    }}
                  >
                    <button
                      data-menu
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        isMenuActive
                          ? 'bg-[#F4F3EF] text-[#161614] font-semibold'
                          : 'text-[#57554F] hover:text-[#161614] hover:bg-[#FAF9F6]'
                      }`}
                      aria-haspopup="menu"
                    >
                      <span className={isMenuActive ? 'text-[#0F6E66]' : 'text-[#85827A]'}>{menu.icon}</span>
                      <span>{menu.label}</span>
                      <ChevronDown className="w-3 h-3 text-[#85827A] transition-transform duration-150 group-hover:rotate-180" />
                    </button>
                    <div className="invisible absolute left-0 top-full pt-1.5 opacity-0 group-hover:visible group-hover:opacity-100 transition-opacity duration-150 z-40">
                      <div className="w-48 rounded-lg border border-[#E6E4DF] bg-white p-1 shadow-[0_12px_28px_-12px_rgba(22,22,20,0.14)]">
                        {menu.items.map((item) => {
                          const isItemActive = activePage === item.id;
                          return (
                            <button
                              key={item.id}
                              onClick={() => onNavigate(item.id)}
                              className={`w-full px-2.5 py-2 rounded-md text-left text-xs transition-colors flex items-center justify-between cursor-pointer ${
                                isItemActive
                                  ? 'bg-[#F4F3EF] text-[#161614] font-semibold'
                                  : 'text-[#57554F] hover:bg-[#FAF9F6] hover:text-[#161614]'
                              }`}
                            >
                              <span>{item.label}</span>
                              {isItemActive && <span className="w-1.5 h-1.5 rounded-full bg-[#0F6E66]" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </nav>
          </div>

          {/* Right: Search, Settings, Notifications & Avatar */}
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenCommandPalette}
              className="hidden sm:flex items-center gap-2.5 px-2.5 py-1.5 rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-xs text-[#85827A] hover:text-[#161614] hover:border-[#CFCBC3] transition-colors cursor-pointer"
              title="Quick search (Cmd+K)"
            >
              <Search className="w-3.5 h-3.5 text-[#85827A]" />
              <span className="text-[#57554F] font-normal pr-2">Jump to...</span>
              <kbd className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-[#E6E4DF] text-[#85827A]">
                ⌘K
              </kbd>
            </button>

            <button
              onClick={() => onNavigate('settings')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                activePage === 'settings'
                  ? 'bg-[#F4F3EF] text-[#161614]'
                  : 'text-[#57554F] hover:text-[#161614] hover:bg-[#FAF9F6]'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Notifications Popover */}
            <div className="relative" ref={notifMenuRef}>
              <button
                onClick={handleOpenNotifications}
                className="p-1.5 text-[#57554F] hover:text-[#161614] hover:bg-[#FAF9F6] rounded-md transition-colors relative cursor-pointer"
                title="Audit & Activity Logs"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#0F6E66]" />
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-lg border border-[#E6E4DF] shadow-[0_14px_32px_-12px_rgba(22,22,20,0.16)] py-2 z-40">
                  <div className="px-3.5 py-2 border-b border-[#E6E4DF] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#161614]">Activity Stream</span>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#0F6E66]">Live</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F0EFEA]">
                    {recentLogs.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[#85827A]">No recent activity recorded</div>
                    ) : (
                      recentLogs.map((log) => (
                        <div key={log.id} className="px-3.5 py-3 hover:bg-[#FAF9F6] text-xs transition-colors">
                          <div className="flex items-center justify-between text-[11px] text-[#85827A]">
                            <span className="font-medium text-[#57554F]">{log.user}</span>
                            <span className="tabular-nums">{formatDateTime(log.timestamp)}</span>
                          </div>
                          <p className="font-medium text-[#161614] mt-0.5">{log.action}</p>
                          <p className="text-[11px] text-[#57554F] truncate mt-0.5">{log.target}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Avatar Dropdown */}
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="flex items-center gap-1.5 p-1 rounded-md hover:bg-[#FAF9F6] transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-md bg-[#161614] text-white flex items-center justify-center font-semibold text-xs shrink-0">
                  {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                </div>
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-lg border border-[#E6E4DF] shadow-[0_14px_32px_-12px_rgba(22,22,20,0.16)] py-1.5 z-40">
                  <div className="px-3.5 py-2.5 border-b border-[#E6E4DF]">
                    <p className="text-xs font-semibold text-[#161614]">{user?.name}</p>
                    <p className="text-[11px] text-[#85827A] truncate">@{user?.username || user?.email}</p>
                    <div className="mt-1.5">
                      <Badge variant="neutral" size="sm">
                        {user?.role.toUpperCase()}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-1 border-b border-[#E6E4DF]">
                    <button
                      onClick={() => {
                        setShowUserMenu(false);
                        onOpenProfile();
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[#57554F] hover:bg-[#FAF9F6] hover:text-[#161614] flex items-center gap-2 cursor-pointer"
                    >
                      <UserIcon className="w-3.5 h-3.5 text-[#85827A]" />
                      <span>Account Profile</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowUserMenu(false);
                        onNavigate('settings');
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[#57554F] hover:bg-[#FAF9F6] hover:text-[#161614] flex items-center gap-2 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#85827A]" />
                      <span>Preferences</span>
                    </button>
                  </div>

                  <div className="p-1">
                    <button
                      onClick={() => {
                        setShowUserMenu(false);
                        logout();
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[#B91C1C] hover:bg-[#FDF2F2] flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Hamburger Toggle */}
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="md:hidden p-1.5 text-[#57554F] hover:text-[#161614] rounded-md hover:bg-[#FAF9F6] cursor-pointer"
              aria-label="Toggle navigation"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {isMobileMenuOpen && (
          <div className="md:hidden py-3 border-t border-[#E6E4DF] space-y-1">
            {navItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium ${
                    isActive
                      ? 'bg-[#F4F3EF] text-[#161614] font-semibold'
                      : 'text-[#57554F] hover:bg-[#FAF9F6] hover:text-[#161614]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={isActive ? 'text-[#161614]' : 'text-[#85827A]'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </div>
                </button>
              );
            })}
            {productMenus.map((menu) => (
              <div key={menu.label} className="pt-2 first:pt-0">
                <div className="flex items-center gap-2.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#85827A]">
                  <span>{menu.icon}</span>
                  <span>{menu.label}</span>
                </div>
                {menu.items.map((item) => {
                  const isItemActive = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onNavigate(item.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`w-full px-9 py-2 rounded-md text-left text-xs ${
                        isItemActive
                          ? 'bg-[#F4F3EF] text-[#161614] font-semibold'
                          : 'text-[#57554F] hover:bg-[#FAF9F6] hover:text-[#161614]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </header>
  );
};
