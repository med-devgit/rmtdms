import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant =
  | 'neutral'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'outline'
  | 'purple';

export interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  className?: string;
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'neutral',
  size = 'md',
  className,
  dot,
}) => {
  const variants = {
    neutral: 'bg-[#F4F3EF] text-[#3F3D38] border-[#E6E4DF]',
    success: 'bg-[#EEF5F3] text-[#0F6E66] border-[#C9E2DC]',
    warning: 'bg-[#FDF6EB] text-[#9A5B13] border-[#F0D9B5]',
    error: 'bg-[#FDF2F2] text-[#B91C1C] border-[#F3CACA]',
    info: 'bg-[#EEF5F3] text-[#0F6E66] border-[#C9E2DC]',
    purple: 'bg-[#F4F3EF] text-[#3F3D38] border-[#E6E4DF]',
    outline: 'bg-white text-[#57554F] border-[#E6E4DF]',
  };

  const dots = {
    neutral: 'bg-[#78756E]',
    success: 'bg-[#0F6E66]',
    warning: 'bg-[#B45309]',
    error: 'bg-[#B91C1C]',
    info: 'bg-[#0F6E66]',
    purple: 'bg-[#78756E]',
    outline: 'bg-[#85827A]',
  };

  const sizes = {
    sm: 'text-[11px] px-2 py-0.5 font-medium',
    md: 'text-xs px-2.5 py-0.5 font-medium',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border leading-tight shrink-0 select-none whitespace-nowrap',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dots[variant])} />}
      {children}
    </span>
  );
};
