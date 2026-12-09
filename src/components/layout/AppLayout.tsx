import React, { useState, useEffect } from 'react';
import { TopNavbar } from './TopNavbar';
import { CommandPalette } from './CommandPalette';
import { BreadcrumbItem } from '../common/Breadcrumb';
import { useAuth } from '../../context/AuthContext';

export interface AppLayoutProps {
  children: React.ReactNode;
  activePage: string;
  onNavigate: (page: string) => void;
  breadcrumbItems: BreadcrumbItem[];
  onOpenProfile: () => void;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  activePage,
  onNavigate,
  breadcrumbItems,
  onOpenProfile,
}) => {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+K or Ctrl+K for command palette
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#FAF9F6] flex flex-col antialiased text-[#161614] font-sans">
      {/* Top Navbar */}
      <TopNavbar
        activePage={activePage}
        onNavigate={onNavigate}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenProfile={onOpenProfile}
      />

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
        {children}
      </main>

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={onNavigate}
      />
    </div>
  );
};
