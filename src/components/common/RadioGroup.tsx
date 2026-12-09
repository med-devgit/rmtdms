import React from 'react';
import { cn } from '../../lib/utils';

export interface RadioOption {
  label: string;
  value: string;
  description?: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  label?: string;
  name: string;
  options: RadioOption[];
  value: string;
  onChange: (value: string) => void;
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  error?: string;
}

export const RadioGroup: React.FC<RadioGroupProps> = ({
  label,
  name,
  options,
  value,
  onChange,
  orientation = 'vertical',
  className,
  error,
}) => {
  return (
    <div className={cn('w-full space-y-2', className)}>
      {label && <label className="block text-xs font-medium text-neutral-700">{label}</label>}
      <div
        className={cn(
          'gap-3',
          orientation === 'vertical' ? 'flex flex-col' : 'flex flex-row flex-wrap'
        )}
      >
        {options.map((opt) => {
          const isSelected = value === opt.value;
          const optId = `radio-${name}-${opt.value}`;

          return (
            <label
              key={opt.value}
              htmlFor={optId}
              className={cn(
                'inline-flex items-start gap-2.5 cursor-pointer text-sm select-none',
                opt.disabled && 'cursor-not-allowed opacity-50'
              )}
            >
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  id={optId}
                  type="radio"
                  name={name}
                  value={opt.value}
                  checked={isSelected}
                  disabled={opt.disabled}
                  onChange={() => onChange(opt.value)}
                  className="peer sr-only"
                />
                <div
                  className={cn(
                    'w-4 h-4 rounded-full border transition-colors flex items-center justify-center',
                    'border-neutral-300 bg-white hover:border-neutral-400',
                    'peer-checked:border-neutral-900',
                    'peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-900 peer-focus-visible:ring-offset-1'
                  )}
                >
                  {isSelected && <div className="w-2 h-2 rounded-full bg-neutral-900" />}
                </div>
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-medium text-neutral-800 leading-tight">{opt.label}</span>
                {opt.description && (
                  <span className="text-xs text-neutral-500 mt-0.5">{opt.description}</span>
                )}
              </div>
            </label>
          );
        })}
      </div>
      {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
    </div>
  );
};
