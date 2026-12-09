import React, { useState, useRef, useEffect } from 'react';
import { cn } from '../../lib/utils';
import { ChevronDown, X, Check } from 'lucide-react';

export interface MultiSelectOption {
  label: string;
  value: string;
}

export interface MultiSelectProps {
  label?: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  error?: string;
  hint?: string;
  className?: string;
  disabled?: boolean;
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
  label,
  options,
  value = [],
  onChange,
  placeholder = 'Select options...',
  error,
  hint,
  className,
  disabled,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleOption = (optValue: string) => {
    if (value.includes(optValue)) {
      onChange(value.filter((v) => v !== optValue));
    } else {
      onChange([...value, optValue]);
    }
  };

  const removeValue = (optValue: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(value.filter((v) => v !== optValue));
  };

  return (
    <div className={cn('w-full space-y-1.5', className)} ref={containerRef}>
      {label && <label className="block text-xs font-medium text-neutral-700">{label}</label>}
      <div className="relative">
        <div
          onClick={() => !disabled && setIsOpen(!isOpen)}
          className={cn(
            'min-h-[36px] w-full rounded-md border bg-white px-2.5 py-1 text-sm transition-colors flex items-center justify-between cursor-pointer flex-wrap gap-1.5',
            'focus-within:ring-1 focus-within:ring-neutral-900 focus-within:border-neutral-900',
            disabled ? 'bg-neutral-50 cursor-not-allowed opacity-60' : 'hover:border-neutral-300',
            error ? 'border-rose-400' : 'border-neutral-200'
          )}
        >
          <div className="flex flex-wrap gap-1 items-center flex-1 pr-2">
            {value.length === 0 ? (
              <span className="text-neutral-400 text-xs py-0.5">{placeholder}</span>
            ) : (
              value.map((val) => {
                const opt = options.find((o) => o.value === val);
                return (
                  <span
                    key={val}
                    className="inline-flex items-center gap-1 bg-neutral-100 text-neutral-800 text-xs px-2 py-0.5 rounded border border-neutral-200"
                  >
                    <span>{opt?.label || val}</span>
                    {!disabled && (
                      <button
                        type="button"
                        onClick={(e) => removeValue(val, e)}
                        className="text-neutral-400 hover:text-neutral-700"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                );
              })
            )}
          </div>
          <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
        </div>

        {isOpen && !disabled && (
          <div className="absolute top-full left-0 mt-1 w-full bg-white border border-neutral-200 rounded-md shadow-lg z-50 py-1 max-h-56 overflow-auto">
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-neutral-400">No options available</div>
            ) : (
              options.map((opt) => {
                const isSelected = value.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    onClick={() => toggleOption(opt.value)}
                    className={cn(
                      'px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer transition-colors',
                      isSelected ? 'bg-neutral-50 text-neutral-900 font-medium' : 'text-neutral-700 hover:bg-neutral-50'
                    )}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-neutral-900" />}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      {error && <p className="text-xs text-rose-500 mt-1">{error}</p>}
      {!error && hint && <p className="text-xs text-neutral-500 mt-1">{hint}</p>}
    </div>
  );
};
