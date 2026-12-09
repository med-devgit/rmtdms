import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { AlertCircle, X } from 'lucide-react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  onClear?: () => void;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      type = 'text',
      label,
      error,
      hint,
      leftIcon,
      rightIcon,
      onClear,
      value,
      id,
      disabled,
      ...props
    },
    ref
  ) => {
    const inputId = id || (label ? `input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-xs font-medium text-[#57554F]">
            {label}
            {props.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="absolute left-3 flex items-center pointer-events-none text-[#85827A]">
              {leftIcon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            type={type}
            value={value}
            disabled={disabled}
            className={cn(
              'w-full h-9 rounded-md border bg-white px-3 py-1.5 text-sm text-[#161614] placeholder:text-[#9A978F] transition-colors',
              'focus:outline-none focus:ring-1 focus:ring-[#161614] focus:border-[#161614]',
              'disabled:bg-[#F4F3EF] disabled:text-[#85827A] disabled:cursor-not-allowed',
              error ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]' : 'border-[#E6E4DF] hover:border-[#CFCBC3]',
              leftIcon ? 'pl-9' : 'pl-3',
              rightIcon || onClear || error ? 'pr-9' : 'pr-3',
              className
            )}
            {...props}
          />
          {onClear && value && !disabled && (
            <button
              type="button"
              onClick={onClear}
              className="absolute right-2.5 p-1 text-neutral-400 hover:text-neutral-600 rounded"
              tabIndex={-1}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {!onClear && error && (
            <div className="absolute right-3 flex items-center pointer-events-none text-rose-500">
              <AlertCircle className="w-4 h-4" />
            </div>
          )}
          {!onClear && !error && rightIcon && (
            <div className="absolute right-3 flex items-center pointer-events-none text-neutral-400">
              {rightIcon}
            </div>
          )}
        </div>
        {error && (
          <p className="text-xs text-rose-500 flex items-center gap-1 mt-1">
            <span>{error}</span>
          </p>
        )}
        {!error && hint && <p className="text-xs text-neutral-500 mt-1">{hint}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';
