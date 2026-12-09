import React from 'react';
import {
  LayoutDashboard,
  Database,
  Network,
  Settings,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Shield,
  Layers,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../common/Badge';

export interface SidebarProps {
  activePage: string;
  onNavigate: (page: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  recordsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  isCollapsed,
  onToggleCollapse,
  recordsCount = 0,
}) => {
  const { user } = useAuth();

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'data',
      label: 'Data Records',
      icon: <Database className="w-4 h-4" />,
      badge: recordsCount > 0 ? String(recordsCount) : undefined,
    },
    { id: 'api', label: 'API Connections', icon: <Network className="w-4 h-4" /> },
    { id: 'forms', label: 'Form Components', icon: <Sliders className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <aside
      className={`relative flex flex-col border-r border-[#dfe4e1] bg-white transition-all duration-200 select-none ${
        isCollapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* Workspace Brand / Header */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-neutral-100">
        {!isCollapsed ? (
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-7 h-7 rounded-md bg-[#17211f] text-white flex items-center justify-center font-bold text-xs shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="flex flex-col truncate">
              <span className="font-semibold text-xs tracking-tight text-neutral-900">
                rmtDMS
              </span>
              <span className="text-[10px] text-neutral-400 font-mono">Management Console</span>
            </div>
          </div>
        ) : (
          <div className="w-7 h-7 mx-auto rounded-md bg-[#17211f] text-white flex items-center justify-center font-bold text-xs shrink-0">
            <Layers className="w-4 h-4" />
          </div>
        )}
      </div>

      {/* Navigation List */}
      <div className="flex-1 py-3 px-2 space-y-1 overflow-y-auto">
        {!isCollapsed && (
          <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
            Workspace
          </div>
        )}

        {navItems.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              title={isCollapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-xs font-medium transition-colors group relative ${
                isActive
                  ? 'bg-[#e6f3f0] text-[#0f766e] font-semibold'
                  : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
              } ${isCollapsed ? 'justify-center px-0' : ''}`}
            >
              <span
                className={`shrink-0 transition-colors ${
                    isActive ? 'text-[#0f766e]' : 'text-neutral-400 group-hover:text-neutral-700'
                }`}
              >
                {item.icon}
              </span>

              {!isCollapsed && (
                <>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge && (
                    <span className="text-[10px] font-medium bg-neutral-200/80 text-neutral-700 px-1.5 py-0.2 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* User Mini Role & Collapse Toggle footer */}
      <div className="p-2 border-t border-neutral-100 bg-neutral-50/50 space-y-2">
        {!isCollapsed && user && (
          <div className="p-2 rounded-md bg-white border border-neutral-200/60 flex items-center justify-between">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-6 h-6 rounded-full bg-neutral-200 flex items-center justify-center text-xs font-semibold text-neutral-700 shrink-0">
                {user.name.charAt(0)}
              </div>
              <div className="truncate">
                <p className="text-[11px] font-medium text-neutral-900 truncate leading-tight">
                  {user.name}
                </p>
                <p className="text-[10px] text-neutral-400 truncate">{user.department}</p>
              </div>
            </div>
            <Badge
              variant={user.role === 'superadmin' ? 'error' : user.role === 'admin' ? 'info' : 'neutral'}
              size="sm"
            >
              {user.role}
            </Badge>
          </div>
        )}

        <button
          onClick={onToggleCollapse}
          className="w-full flex items-center justify-center p-1.5 text-xs text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-md transition-colors"
          title={isCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!isCollapsed && <span className="ml-1 text-[11px]">Collapse menu</span>}
        </button>
      </div>
    </aside>
  );
};
