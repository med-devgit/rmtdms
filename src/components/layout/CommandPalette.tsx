import React, { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import {
  Search,
  LayoutDashboard,
  Settings,
  Database,
  BarChart3,
  BookOpenCheck,
  BookOpen,
  GitBranch,
} from 'lucide-react';

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (page: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (isOpen) setQuery('');
  }, [isOpen]);

  const commands = [
    {
      group: 'General',
      items: [
        { id: 'nav-dashboard', label: 'Overview Dashboard', icon: <LayoutDashboard className="w-3.5 h-3.5" />, action: () => onNavigate('dashboard') },
        { id: 'nav-settings', label: 'Settings & Governance', icon: <Settings className="w-3.5 h-3.5" />, action: () => onNavigate('settings') },
      ],
    },
    {
      group: 'PRISM Workspace',
      items: [
        { id: 'nav-prism-overview', label: 'PRISM Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" />, action: () => onNavigate('prism-overview') },
        { id: 'nav-prism-contacts', label: 'PRISM Contact Database', icon: <Database className="w-3.5 h-3.5" />, action: () => onNavigate('prism-contact-database') },
        { id: 'nav-prism-scores', label: 'PRISM Scores', icon: <BarChart3 className="w-3.5 h-3.5" />, action: () => onNavigate('prism-insights') },
        { id: 'nav-prism-quiz', label: 'PRISM Quiz Results', icon: <BookOpenCheck className="w-3.5 h-3.5" />, action: () => onNavigate('prism-quiz-results') },
        { id: 'nav-prism-stats', label: 'PRISM Statistics', icon: <BarChart3 className="w-3.5 h-3.5" />, action: () => onNavigate('prism-statistics') },
      ],
    },
    {
      group: 'INTRO & PTS',
      items: [
        { id: 'nav-intro-contacts', label: 'INTRO Contact Database', icon: <BookOpen className="w-3.5 h-3.5" />, action: () => onNavigate('intro-contact-database') },
        { id: 'nav-intro-scores', label: 'INTRO Scores', icon: <BarChart3 className="w-3.5 h-3.5" />, action: () => onNavigate('intro-scores') },
        { id: 'nav-pts-tracking', label: 'PTS Action Plan Tracking', icon: <GitBranch className="w-3.5 h-3.5" />, action: () => onNavigate('pts-action-plan-tracking') },
      ],
    },
  ];

  const filteredCommands = commands
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => item.label.toLowerCase().includes(query.toLowerCase())),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="lg" showCloseButton={false}>
      <div className="-mx-6 -my-5">
        <div className="flex items-center px-4 border-b border-[#E6E4DF]">
          <Search className="w-4 h-4 text-[#85827A] mr-3 shrink-0" />
          <input
            type="text"
            placeholder="Jump to a workspace or page..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            className="w-full py-3.5 text-sm bg-transparent outline-none placeholder:text-[#9A978F] text-[#161614]"
          />
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[#E6E4DF] bg-[#FAF9F6] text-[#85827A]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-3">
          {filteredCommands.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#85827A]">No matching pages found</div>
          ) : (
            filteredCommands.map((group) => (
              <div key={group.group}>
                <div className="px-3 py-1 text-[10px] font-semibold text-[#85827A] uppercase tracking-[0.12em]">
                  {group.group}
                </div>
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        item.action();
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs text-[#161614] hover:bg-[#F4F3EF] rounded-md transition-colors text-left group cursor-pointer"
                    >
                      <span className="text-[#85827A] group-hover:text-[#161614]">{item.icon}</span>
                      <span className="flex-1 font-medium">{item.label}</span>
                      <span className="text-[10px] text-[#85827A] font-mono opacity-0 group-hover:opacity-100 transition-opacity">↵</span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#E6E4DF] bg-[#FAF9F6] flex items-center justify-between text-[11px] text-[#85827A]">
          <span>Select a destination to navigate</span>
          <span className="font-mono">⌘K</span>
        </div>
      </div>
    </Modal>
  );
};
