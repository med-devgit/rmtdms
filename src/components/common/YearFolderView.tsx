import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Folder, FolderOpen, Plus } from 'lucide-react';
import { Button } from './Button';
import { formatDateTime } from '../../lib/utils';

export interface YearFolderSummary {
  year: number;
  count: number;
  detailText?: string;
  latestUpdatedAt?: string;
}

interface YearFolderViewProps {
  storageKey: string;
  sectionTitle: string;
  sectionDescription: string;
  itemLabelSingular: string;
  itemLabelPlural: string;
  summaries: YearFolderSummary[];
  selectedYear: number | null;
  onSelectYear: (year: number | null) => void;
  children: React.ReactNode;
}

const loadCustomYears = (storageKey: string): number[] => {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed)
      ? parsed.map(Number).filter((y) => Number.isInteger(y) && y >= 2000 && y <= 2100)
      : [];
  } catch {
    return [];
  }
};

export const YearFolderView: React.FC<YearFolderViewProps> = ({
  storageKey,
  sectionTitle,
  sectionDescription,
  itemLabelSingular,
  itemLabelPlural,
  summaries,
  selectedYear,
  onSelectYear,
  children,
}) => {
  const currentYear = new Date().getFullYear();
  const [customYears, setCustomYears] = useState<number[]>(() => loadCustomYears(storageKey));
  const [isAddingYear, setIsAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState(String(currentYear + 1));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(customYears));
    } catch {
      // Ignore storage write failures.
    }
  }, [customYears, storageKey]);

  const summaryByYear = new Map<number, YearFolderSummary>();
  summaries.forEach((summary) => summaryByYear.set(summary.year, summary));

  const allYears = Array.from(
    new Set<number>([currentYear, ...summaries.map((s) => s.year), ...customYears]),
  ).sort((a, b) => b - a);

  const handleCreateYearFolder = (event: React.FormEvent) => {
    event.preventDefault();
    const parsedYear = Number.parseInt(newYearInput.trim(), 10);
    if (!Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100) return;
    if (!customYears.includes(parsedYear)) {
      setCustomYears((current) => [...current, parsedYear]);
    }
    setIsAddingYear(false);
    setNewYearInput(String(parsedYear + 1));
    onSelectYear(parsedYear);
  };

  if (selectedYear !== null) {
    const activeSummary = summaryByYear.get(selectedYear);
    const activeCount = activeSummary?.count || 0;
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#E6E4DF] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectYear(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57554F] hover:text-[#161614] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All years
            </button>
            <span className="h-4 w-px bg-[#E6E4DF]" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-[#0F6E66]" />
              <h2 className="text-sm font-semibold text-[#161614] tabular-nums">{selectedYear}</h2>
              <span className="text-xs text-[#85827A] tabular-nums">
                · {activeCount} {activeCount === 1 ? itemLabelSingular : itemLabelPlural}
              </span>
            </div>
          </div>

          {allYears.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => onSelectYear(year)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    year === selectedYear
                      ? 'bg-[#161614] text-white'
                      : 'border border-[#E6E4DF] bg-white text-[#57554F] hover:border-[#CFCBC3] hover:text-[#161614]'
                  }`}
                >
                  {year}
                </button>
              ))}
            </div>
          )}
        </div>

        {children}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#161614]">{sectionTitle}</h2>
          <p className="mt-0.5 text-xs text-[#57554F]">{sectionDescription}</p>
        </div>

        {isAddingYear ? (
          <form onSubmit={handleCreateYearFolder} className="flex items-center gap-2">
            <input
              type="number"
              min={2000}
              max={2100}
              value={newYearInput}
              onChange={(event) => setNewYearInput(event.target.value)}
              placeholder="e.g. 2027"
              className="h-8 w-24 rounded-md border border-[#E6E4DF] bg-white px-2.5 text-xs text-[#161614] tabular-nums focus:border-[#161614] focus:outline-none"
              autoFocus
            />
            <Button type="submit" variant="primary" size="sm">Create</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsAddingYear(false)}>Cancel</Button>
          </form>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              const nextSuggested = Math.max(currentYear, ...allYears) + 1;
              setNewYearInput(String(nextSuggested));
              setIsAddingYear(true);
            }}
          >
            New year folder
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {allYears.map((year) => {
          const summary = summaryByYear.get(year);
          const count = summary?.count || 0;
          const isCurrent = year === currentYear;
          return (
            <button
              key={year}
              type="button"
              onClick={() => onSelectYear(year)}
              className="paper-sheet group flex min-h-[168px] flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors">
                  <Folder className="h-4 w-4" />
                </div>
                <div className="flex items-center gap-2">
                  {isCurrent && (
                    <span className="rounded-md border border-[#C9E2DC] bg-[#EEF5F3] px-2 py-0.5 text-[10px] font-medium text-[#0F6E66]">
                      Current
                    </span>
                  )}
                  <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
                </div>
              </div>

              <h3 className="mt-5 text-xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">
                {year}
              </h3>
              <p className="mt-1 text-xs text-[#57554F] tabular-nums">
                {count} {count === 1 ? itemLabelSingular : itemLabelPlural}
                {summary?.detailText ? ` · ${summary.detailText}` : ''}
              </p>

              <div className="mt-auto border-t border-[#F0EFEA] pt-3.5 text-[11px] text-[#85827A] tabular-nums">
                {summary?.latestUpdatedAt
                  ? `Updated ${formatDateTime(summary.latestUpdatedAt)}`
                  : 'Empty folder'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
