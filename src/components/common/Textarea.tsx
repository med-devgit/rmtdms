import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';
import { AlertCircle } from 'lucide-react';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
  maxLength?: number;
  showCount?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      className,
      label,
      error,
      hint,
      maxLength,
      showCount,
      value,
      id,
      disabled,
      rows = 3,
      ...props
    },
    ref
  ) => {
    const textareaId = id || (label ? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);
    const currentLength = typeof value === 'string' ? value.length : 0;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <div className="flex justify-between items-center">
            <label htmlFor={textareaId} className="block text-xs font-medium text-neutral-700">
              {label}
              {props.required && <span className="text-rose-500 ml-0.5">*</span>}
            </label>
            {showCount && maxLength && (
              <span className="text-[11px] text-neutral-400">
                {currentLength}/{maxLength}
              </span>
            )}
          </div>
        )}
        <div className="relative">
          <textarea
            ref={ref}
            id={textareaId}
            value={value}
            disabled={disabled}
            rows={rows}
            maxLength={maxLength}
            className={cn(
              'w-full rounded-md border bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors resize-y min-h-[70px]',
              'focus:outline-none focus:ring-1 focus:ring-neutral-900 focus:border-neutral-900',
              'disabled:bg-neutral-50 disabled:text-neutral-500 disabled:cursor-not-allowed',
              error ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500' : 'border-neutral-200 hover:border-neutral-300',
              className
            )}
            {...props}
          />
        </div>
        {error && (
          <p className="text-xs text-rose-500 flex items-center gap-1 mt-1">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{error}</span>
          </p>
        )}
        {!error && hint && <p className="text-xs text-neutral-500 mt-1">{hint}</p>}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';
