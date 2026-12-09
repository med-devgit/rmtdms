import React from 'react';
import { cn } from '../../lib/utils';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center p-8 border border-dashed border-[#D2CFC8] rounded-lg bg-[#FAF9F6]',
        className
      )}
    >
      {icon && (
        <div className="w-10 h-10 rounded-md bg-white border border-[#E6E4DF] flex items-center justify-center text-[#57554F] mb-3 shadow-[0_1px_2px_rgba(22,22,20,0.03)]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#161614]">{title}</h3>
      {description && (
        <p className="text-xs text-[#57554F] mt-1 max-w-sm leading-relaxed">{description}</p>
      )}
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex items-center gap-2 mt-4">
          {secondaryActionLabel && (
            <Button variant="outline" size="sm" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
          {actionLabel && (
            <Button size="sm" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
