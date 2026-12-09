import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { ChevronDown, AlertCircle } from 'lucide-react';

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  error?: string;
  hint?: string;
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, options, error, hint, placeholder, id, disabled, value, ...props }, ref) => {
    const selectId = id || (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-xs font-medium text-[#57554F]">
            {label}
            {props.required && <span className="text-[#B91C1C] ml-0.5">*</span>}
          </label>
        )}
        <div className="relative flex items-center">
          <select
            ref={ref}
            id={selectId}
            value={value}
            disabled={disabled}
            className={cn(
              'w-full h-9 rounded-md border bg-white pl-3 pr-8 py-1.5 text-sm text-[#161614] appearance-none transition-colors cursor-pointer',
              'focus:outline-none focus:ring-1 focus:ring-[#161614] focus:border-[#161614]',
              'disabled:bg-[#F4F3EF] disabled:text-[#85827A] disabled:cursor-not-allowed',
              error ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]' : 'border-[#E6E4DF] hover:border-[#CFCBC3]',
              className
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="absolute right-3 flex items-center pointer-events-none text-neutral-400">
            {error ? <AlertCircle className="w-4 h-4 text-rose-500" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </div>
        {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
        {!error && hint && <p className="text-xs text-neutral-500 mt-1">{hint}</p>}
      </div>
    );
  }
);

Select.displayName = 'Select';
