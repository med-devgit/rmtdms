import React from 'react';
import { cn } from '../../lib/utils';
import { Calendar as CalendarIcon, X } from 'lucide-react';

export interface DatePickerProps {
  label?: string;
  value: string;
  onChange: (date: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  className?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder = 'YYYY-MM-DD',
  className,
  min,
  max,
  disabled,
}) => {
  const dateId = label ? `date-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined;

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {label && <label htmlFor={dateId} className="block text-xs font-medium text-neutral-700">{label}</label>}
      <div className="relative flex items-center">
        <div className="absolute left-3 flex items-center pointer-events-none text-neutral-400">
          <CalendarIcon className="w-4 h-4" />
        </div>
        <input
          id={dateId}
          type="date"
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'w-full h-9 rounded-md border bg-white pl-9 pr-8 py-1.5 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors cursor-pointer',
            'focus:outline-none focus:ring-1 focus:ring-neutral-900 focus:border-neutral-900',
            'disabled:bg-neutral-50 disabled:text-neutral-500 disabled:cursor-not-allowed',
            error ? 'border-rose-400 focus:border-rose-500' : 'border-neutral-200 hover:border-neutral-300'
          )}
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-2.5 p-1 text-neutral-400 hover:text-neutral-600 rounded"
            title="Clear date"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
      {!error && hint && <p className="text-xs text-neutral-500 mt-1">{hint}</p>}
    </div>
  );
};
