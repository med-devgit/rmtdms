import React from 'react';
import { DataRecord, ActivityLog, User } from '../types';
import { Badge } from '../components/common/Badge';
import { formatDate } from '../lib/utils';
import {
  ShieldCheck,
  Activity,
  ArrowRight,
  CheckCircle2,
  Lock,
  Database,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface DashboardPageProps {
  records: DataRecord[];
  users: User[];
  logs: ActivityLog[];
  onNavigate: (page: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  records,
  users,
  logs,
  onNavigate,
}) => {
  const { user } = useAuth();

  const totalRecords = records.length;
  const activeMembersCount = users.filter((u) => u.status === 'active').length;
  const recentLogs = logs.slice(0, 6);

  const quickModules = [
    {
      id: 'prism-overview',
      title: 'PRISM Overview',
      description: 'Review active cohorts, Moodle activity, quiz completion, and upcoming deadlines.',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'prism-contact-database',
      title: 'Contact Database',
      description: 'Manage participant batches, group assignments, and spreadsheet imports.',
      icon: <Database className="w-4 h-4" />,
    },
    {
      id: 'settings',
      title: 'Security & Governance',
      description: 'Configure session timeouts, password policies, roles, and storage limits.',
      icon: <Lock className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            Workspace Console
          </p>
          <h1 className="mt-1.5 text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-[#161614]">
            Overview
          </h1>
          <p className="text-xs text-[#57554F] mt-1">
            Welcome back, {user?.name}. Regulatory data workflows and governance controls are ready.
          </p>
        </div>
        <Badge variant="success" size="sm" dot>
          System Operational
        </Badge>
      </header>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="paper-sheet p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#57554F]">Ingested Records</span>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">
              {totalRecords.toLocaleString()}
            </div>
            <p className="mt-1.5 text-[11px] text-[#85827A]">
              {totalRecords === 0 ? 'Ready for spreadsheet upload' : 'Committed into storage'}
            </p>
          </div>
        </div>

        <div className="paper-sheet p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#57554F]">Team Directory</span>
          </div>
          <div className="mt-4">
            <div className="text-2xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">
              {users.length.toLocaleString()}
            </div>
            <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-[#0F6E66] font-medium">
              <CheckCircle2 className="w-3 h-3" />
              <span>{activeMembersCount} active accounts</span>
            </div>
          </div>
        </div>

        <div className="paper-sheet p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#57554F]">System Status</span>
            <ShieldCheck className="w-4 h-4 text-[#0F6E66]" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-semibold tracking-[-0.02em] text-[#161614]">
              Operational
            </div>
            <p className="mt-1.5 text-[11px] text-[#57554F]">
              All regulatory workflows nominal
            </p>
          </div>
        </div>
      </section>

      {/* Main Grid: Operational Modules & Activity Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <section className="paper-sheet p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E6E4DF] pb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#161614]">
                  Operational Modules
                </h2>
                <p className="text-xs text-[#57554F] mt-0.5">
                  Direct access to core workspace records and governance settings.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {quickModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="p-4 rounded-lg border border-[#E6E4DF] hover:border-[#161614] bg-[#FAF9F6] hover:bg-white cursor-pointer transition-colors text-left group flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="w-8 h-8 rounded-md border border-[#E6E4DF] bg-white text-[#161614] flex items-center justify-center group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors">
                        {mod.icon}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#85827A] group-hover:text-[#161614] group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="text-xs font-semibold text-[#161614] mt-3.5">
                      {mod.title}
                    </h3>
                    <p className="text-[11px] text-[#57554F] mt-1 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right 1 Col: Audit Stream */}
        <section className="paper-sheet flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E4DF] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">Activity Stream</h2>
              <p className="text-xs text-[#57554F] mt-0.5">Recent operational audit log</p>
            </div>
            <Activity className="w-4 h-4 text-[#85827A]" />
          </div>

          <div className="p-5 divide-y divide-[#F0EFEA] flex-1 overflow-y-auto max-h-[380px]">
            {recentLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#85827A]">
                No recent activity recorded
              </div>
            ) : (
              recentLogs.map((log) => (
                <div key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                  <div className="flex items-center justify-between text-[11px] text-[#85827A]">
                    <span className="font-medium text-[#57554F]">{log.user}</span>
                    <span className="tabular-nums">{formatDate(log.timestamp)}</span>
                  </div>
                  <p className="font-medium text-[#161614] mt-1">{log.action}</p>
                  <p className="text-[#57554F] truncate mt-0.5">{log.target}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
