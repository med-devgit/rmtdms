import React, { forwardRef, useEffect, useRef } from 'react';
import { cn } from '../../lib/utils';
import { Check, Minus } from 'lucide-react';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  description?: string;
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, checked, indeterminate, disabled, id, onChange, ...props }, ref) => {
    const defaultRef = useRef<HTMLInputElement>(null);
    const resolvedRef = (ref || defaultRef) as React.MutableRefObject<HTMLInputElement>;
    const inputId = id || (typeof label === 'string' ? `checkbox-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    useEffect(() => {
      if (resolvedRef.current) {
        resolvedRef.current.indeterminate = Boolean(indeterminate);
      }
    }, [indeterminate, resolvedRef]);

    return (
      <label
        htmlFor={inputId}
        className={cn(
          'inline-flex items-start gap-2.5 cursor-pointer text-sm select-none',
          disabled && 'cursor-not-allowed opacity-50',
          className
        )}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            ref={resolvedRef}
            id={inputId}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={onChange}
            className="peer sr-only"
            {...props}
          />
          <div
            className={cn(
              'w-4 h-4 rounded-[4px] border transition-colors flex items-center justify-center',
              'border-[#CFCBC3] bg-white hover:border-[#85827A]',
              'peer-checked:bg-[#161614] peer-checked:border-[#161614]',
              indeterminate && 'bg-[#161614] border-[#161614]',
              'peer-focus-visible:ring-2 peer-focus-visible:ring-[#161614] peer-focus-visible:ring-offset-1'
            )}
          >
            {indeterminate ? (
              <Minus className="w-3 h-3 text-white stroke-[3]" />
            ) : (
              checked && <Check className="w-3 h-3 text-white stroke-[3]" />
            )}
          </div>
        </div>
        {(label || description) && (
          <div className="flex flex-col">
            {label && <span className="text-xs font-medium text-[#161614] leading-tight">{label}</span>}
            {description && <span className="text-xs text-[#57554F] mt-0.5 leading-normal">{description}</span>}
          </div>
        )}
      </label>
    );
  }
);

Checkbox.displayName = 'Checkbox';
