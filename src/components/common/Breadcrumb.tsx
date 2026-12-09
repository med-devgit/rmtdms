import React from 'react';
import { ChevronRight, Home } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  showHome?: boolean;
  onHomeClick?: () => void;
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({
  items,
  showHome = true,
  onHomeClick,
}) => {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center text-xs text-neutral-500">
      <ol className="flex items-center gap-1.5 flex-wrap">
        {showHome && (
          <li className="flex items-center">
            <button
              onClick={onHomeClick}
              className="text-neutral-400 hover:text-neutral-700 transition-colors p-0.5 rounded flex items-center"
              title="Home"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </li>
        )}
        {items.map((item, index) => (
          <li key={index} className="flex items-center gap-1.5">
            <ChevronRight className="w-3 h-3 text-neutral-400 shrink-0" />
            {item.active || (!item.onClick && !item.href) ? (
              <span className="font-medium text-neutral-900 truncate max-w-[200px]">
                {item.label}
              </span>
            ) : (
              <button
                onClick={item.onClick}
                className="hover:text-neutral-900 transition-colors truncate max-w-[180px]"
              >
                {item.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
};
