import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'subtle';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      disabled,
      type = 'button',
      ...props
    },
    ref
  ) => {
    const baseStyles =
      'inline-flex items-center justify-center font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#161614] focus-visible:ring-offset-1 focus-visible:ring-offset-[#FAF9F6] disabled:opacity-45 disabled:pointer-events-none select-none rounded-md cursor-pointer';

    const variants = {
      primary: 'bg-[#161614] text-white hover:bg-[#2b2a27] active:bg-black shadow-[0_1px_2px_rgba(22,22,20,0.08)]',
      secondary: 'bg-[#F4F3EF] text-[#161614] border border-[#E6E4DF] hover:bg-[#ECEAE4] hover:border-[#D2CFC8] active:bg-[#E4E1DA]',
      outline: 'border border-[#E6E4DF] bg-white text-[#161614] hover:bg-[#FAF9F6] hover:border-[#CFCBC3] active:bg-[#F4F3EF] shadow-[0_1px_1px_rgba(22,22,20,0.02)]',
      ghost: 'text-[#57554F] hover:bg-[#F4F3EF] hover:text-[#161614] active:bg-[#ECEAE4]',
      destructive: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] active:bg-[#7F1D1D] focus-visible:ring-[#B91C1C]',
      subtle: 'bg-[#FAF9F6] text-[#57554F] border border-[#E6E4DF] hover:bg-[#F4F3EF] hover:text-[#161614]',
    };

    const sizes = {
      sm: 'h-8 px-3 text-xs gap-1.5',
      md: 'h-9 px-4 text-sm gap-2',
      lg: 'h-10 px-5 text-base gap-2.5',
      icon: 'h-9 w-9 p-0',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-current shrink-0" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        {children && <span className="truncate">{children}</span>}
        {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
