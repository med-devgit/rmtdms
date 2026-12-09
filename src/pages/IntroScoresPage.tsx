import React, { useEffect, useState } from 'react';
import * as XLSX from '@e965/xlsx';
import { ArrowLeft, ArrowRight, BarChart3, Columns3, Gauge, Plus, Save, Trash2, Upload } from 'lucide-react';
import { Button } from '../components/common/Button';
import { YearFolderView, YearFolderSummary } from '../components/common/YearFolderView';
import { getBatchYear } from '../lib/utils';
import { ContactBatch, ContactGroup, DataRecord } from '../types';

const CONTACT_BATCHES_KEY = 'dms_intro_contact_batches_v1';
const SCORE_BATCHES_KEY = 'dms_intro_score_batches_v1';
const QUIZ_COLUMNS = ['Pre Test', 'Mod 2', 'Mod 3', 'Mod 4', 'Mod 5', 'Mod 6', 'Post Test'] as const;
type QuizColumn = typeof QUIZ_COLUMNS[number];
type ScoreTab = 'Data' | QuizColumn;
type ScoreValues = Record<string, string>;
type SpreadsheetRow = Record<string, unknown>;
interface UploadedWorksheet {
  fileName: string;
  columns: string[];
  visibleColumns?: string[];
  rows: Record<string, string>[];
}
interface UnmatchedScoreRow {
  id: string;
  name: string;
  score: string;
}

interface IntroScoreBatch {
  id: string;
  name: string;
  description: string;
  sourceContactBatchId: string;
  scores: Record<string, ScoreValues>;
  uploadedTabs?: Partial<Record<QuizColumn, boolean>>;
  uploadedWorksheets?: Partial<Record<QuizColumn, UploadedWorksheet>>;
  manualPostedRows?: Partial<Record<QuizColumn, Record<string, string>>>;
  updatedAt: string;
  year?: number;
}

const loadLocal = <T,>(key: string, fallback: T): T => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
};

const parseScore = (value: string | undefined) => {
  const score = Number(value?.trim());
  return value?.trim() && Number.isFinite(score) ? score : null;
};

const formatValue = (value: number | null) => value === null ? '-' : value.toFixed(1);
const formatDateTime = (value: string) => new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format(new Date(value));
const average = (values: Array<number | null>) => {
  const validValues = values.filter((value): value is number => value !== null);
  return validValues.length ? validValues.reduce((total, value) => total + value, 0) / validValues.length : null;
};
const normalizeFieldName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const getField = (record: DataRecord, aliases: string[]) => {
  const fields = Object.entries(record.customFields || {}).reduce<Record<string, string>>((result, [key, value]) => {
    result[normalizeFieldName(key)] = value;
    return result;
  }, {});
  return aliases.map(normalizeFieldName).map((alias) => fields[alias]).find((value) => value !== undefined && value.trim() !== '') || '';
};
const getName = (record: DataRecord) =>
  getField(record, [
    'Name (Given Name/s, Middle Initial, Last Name)',
    'Name',
    'Full Name',
    'Contact Name',
    'Focal name (First Name, Middle Initial, Surname)',
  ]) ||
  Object.entries(record.customFields || {}).find(([key, value]) => {
    const normalizedKey = normalizeFieldName(key);
    return normalizedKey.includes('name') && (normalizedKey.includes('given') || normalizedKey.includes('focal')) && String(value || '').trim();
  })?.[1]?.trim() ||
  (!/^imported record\s*\d*$/i.test(record.name?.trim() || '') ? record.name : '') ||
  'Unnamed person';
const getSpreadsheetValue = (row: SpreadsheetRow, aliases: string[]) => {
  const fields = Object.entries(row).reduce<Record<string, string>>((result, [key, value]) => {
    result[normalizeFieldName(key)] = String(value ?? '').trim();
    return result;
  }, {});
  return aliases.map(normalizeFieldName).map((alias) => fields[alias]).find((value) => value) || '';
};
const getTotalPoints = (row: SpreadsheetRow) => {
  const totalPointsEntry = Object.entries(row).find(([key, value]) => {
    const normalizedKey = normalizeFieldName(key);
    return normalizedKey.startsWith('totalpoints') && String(value ?? '').trim() !== '';
  });
  return totalPointsEntry ? String(totalPointsEntry[1] ?? '').trim() : '';
};
const getFirstAndLastNameKey = (value: string) => {
  const normalizedName = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:atty|engr)\.?/gi, ' ')
    .replace(/\b(?:jr|sr|ii|iii|iv)\.?$/gi, ' ')
    .toLowerCase()
    .trim();
  const commaParts = normalizedName.split(',').map((part) => part.replace(/[^a-z0-9]+/g, ' ').trim()).filter(Boolean);
  if (commaParts.length >= 2) {
    const surname = commaParts[0].split(/\s+/).filter(Boolean).at(-1) || '';
    const firstName = commaParts[1].split(/\s+/).filter(Boolean)[0] || '';
    return firstName && surname ? `${firstName}:${surname}` : '';
  }
  const nameParts = normalizedName.replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  return nameParts.length >= 2 ? `${nameParts[0]}:${nameParts.at(-1)}` : '';
};

export const IntroScoresPage: React.FC = () => {
  const [contactBatches, setContactBatches] = useState<ContactBatch[]>(() => loadLocal(CONTACT_BATCHES_KEY, []));
  const [scoreBatches, setScoreBatches] = useState<IntroScoreBatch[]>(() => loadLocal(SCORE_BATCHES_KEY, []));
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedScoreBatchId, setSelectedScoreBatchId] = useState<string | null>(null);
  const [selectedContactBatchId, setSelectedContactBatchId] = useState('');
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState<ScoreTab>('Data');
  const [uploadMessage, setUploadMessage] = useState('');
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [unmatchedRows, setUnmatchedRows] = useState<UnmatchedScoreRow[]>([]);
  const [manualMatches, setManualMatches] = useState<Record<string, string>>({});
  const [manualMatchNames, setManualMatchNames] = useState<Record<string, string>>({});

  useEffect(() => {
    setContactBatches(loadLocal(CONTACT_BATCHES_KEY, []));
  }, []);

  useEffect(() => {
    localStorage.setItem(SCORE_BATCHES_KEY, JSON.stringify(scoreBatches));
  }, [scoreBatches]);

  const selectedScoreBatch = scoreBatches.find((batch) => batch.id === selectedScoreBatchId);
  const linkedContactBatch = selectedScoreBatch
    ? contactBatches.find((batch) => batch.id === selectedScoreBatch.sourceContactBatchId)
    : undefined;
  const availableContactBatches = contactBatches.filter((batch) => !scoreBatches.some((scoreBatch) => scoreBatch.sourceContactBatchId === batch.id));

  const createScoreBatch = () => {
    const sourceBatch = contactBatches.find((batch) => batch.id === selectedContactBatchId);
    if (!sourceBatch) return;
    const targetYear = selectedYear ?? getBatchYear(sourceBatch);
    const batch: IntroScoreBatch = {
      id: `intro-score-${Date.now()}`,
      name: `${sourceBatch.name} Scores`,
      description: `Scores from all generated groups in ${sourceBatch.name}`,
      sourceContactBatchId: sourceBatch.id,
      scores: {},
      uploadedTabs: {},
      uploadedWorksheets: {},
      manualPostedRows: {},
      updatedAt: new Date().toISOString(),
      year: targetYear,
    };
    setSelectedYear(targetYear);
    setScoreBatches((current) => [batch, ...current]);
    setSelectedScoreBatchId(batch.id);
    setSelectedContactBatchId('');
    setShowAddBatch(false);
  };

  const updateScore = (recordId: string, column: QuizColumn, value: string) => {
    if (!selectedScoreBatch) return;
    setScoreBatches((current) => current.map((batch) => batch.id === selectedScoreBatch.id
      ? { ...batch, scores: { ...batch.scores, [recordId]: { ...(batch.scores[recordId] || {}), [column]: value } }, updatedAt: new Date().toISOString() }
      : batch));
  };

  const deleteScoreBatch = () => {
    if (!selectedScoreBatch) return;
    setScoreBatches((current) => current.filter((batch) => batch.id !== selectedScoreBatch.id));
    setSelectedScoreBatchId(null);
  };

  const handleUpload = async (file: File) => {
    if (!selectedScoreBatch || activeTab === 'Data') return;
    setUnmatchedRows([]);
    setManualMatches({});
    setManualMatchNames({});
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<SpreadsheetRow>(firstSheet, { defval: '' });
      const columns = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
      const worksheet: UploadedWorksheet = {
        fileName: file.name,
        columns,
        visibleColumns: columns,
        rows: rows.map((row) => Object.fromEntries(columns.map((column) => [column, String(row[column] ?? '')]))),
      };
      setScoreBatches((current) => current.map((batch) => batch.id === selectedScoreBatch.id
        ? {
          ...batch,
          uploadedTabs: { ...(batch.uploadedTabs || {}), [activeTab]: true },
          uploadedWorksheets: { ...(batch.uploadedWorksheets || {}), [activeTab]: worksheet },
          updatedAt: new Date().toISOString(),
        }
        : batch));
      setUploadMessage(`${activeTab}: loaded ${rows.length} spreadsheet row${rows.length === 1 ? '' : 's'}. Select Post scores to send matched scores to the Data tab.`);
    } catch {
      setUploadMessage('The spreadsheet could not be read. Please upload a valid Excel file.');
    }
  };

  const groups: ContactGroup[] = linkedContactBatch?.groups || [];
  const activeWorksheet = activeTab === 'Data' ? undefined : selectedScoreBatch?.uploadedWorksheets?.[activeTab];
  const visibleWorksheetColumns = activeWorksheet?.visibleColumns || activeWorksheet?.columns || [];
  const postScores = () => {
    if (!selectedScoreBatch || activeTab === 'Data' || !activeWorksheet) return;
    const recordsByName = new Map<string, DataRecord | null>();
    const uniqueRecords = Array.from(new Map(groups.flatMap((group) => group.records).map((record) => [record.id, record])).values());
    uniqueRecords.forEach((record) => {
      const nameKey = getFirstAndLastNameKey(getName(record));
      if (!nameKey) return;
      const existingRecord = recordsByName.get(nameKey);
      recordsByName.set(nameKey, existingRecord === undefined || existingRecord?.id === record.id ? record : null);
    });
    const postedRecordIds = new Set<string>();
    let unmatched = 0;
    let missingTotalPoints = 0;
    const postedScores: Record<string, ScoreValues> = {};
    const nextUnmatchedRows: UnmatchedScoreRow[] = [];
    const savedManualMatches = selectedScoreBatch.manualPostedRows?.[activeTab] || {};

    activeWorksheet.rows.forEach((row, rowIndex) => {
      const rowId = `${activeTab}-${rowIndex}`;
      if (savedManualMatches[rowId]) return;
      const name = getSpreadsheetValue(row, [
        'Full Name (Given Name, M.I, Surname)',
        'Name (Given Name/s, Middle Initial, Last Name)',
        'Name',
        'Full Name',
        'Contact Name',
        'Focal name (First Name, Middle Initial, Surname)',
      ]);
      const score = getTotalPoints(row);
      const record = recordsByName.get(getFirstAndLastNameKey(name));
      if (!score) {
        if (name) missingTotalPoints += 1;
        return;
      }
      if (!record) {
        if (name) {
          unmatched += 1;
          nextUnmatchedRows.push({ id: rowId, name, score });
        }
        return;
      }
      postedScores[record.id] = { ...(selectedScoreBatch.scores[record.id] || {}), [activeTab]: score };
      postedRecordIds.add(record.id);
    });

    setScoreBatches((current) => current.map((batch) => batch.id === selectedScoreBatch.id
      ? { ...batch, scores: { ...batch.scores, ...postedScores }, updatedAt: new Date().toISOString() }
      : batch));
    setUnmatchedRows(nextUnmatchedRows);
    setManualMatches({});
    setManualMatchNames({});
    const posted = postedRecordIds.size;
    setUploadMessage(`${activeTab}: posted Total points for ${posted} participant${posted === 1 ? '' : 's'} to the Data tab${unmatched ? `; ${unmatched} row${unmatched === 1 ? '' : 's'} did not match a unique contact` : ''}${missingTotalPoints ? `; ${missingTotalPoints} row${missingTotalPoints === 1 ? '' : 's'} had no Total points value` : ''}.`);
  };
  const postManualMatch = (row: UnmatchedScoreRow) => {
    if (!selectedScoreBatch || activeTab === 'Data') return;
    const recordId = manualMatches[row.id];
    if (!recordId) return;
    setScoreBatches((current) => current.map((batch) => batch.id === selectedScoreBatch.id
      ? {
        ...batch,
        scores: {
          ...batch.scores,
          [recordId]: { ...(batch.scores[recordId] || {}), [activeTab]: row.score },
        },
        manualPostedRows: {
          ...(batch.manualPostedRows || {}),
          [activeTab]: { ...(batch.manualPostedRows?.[activeTab] || {}), [row.id]: recordId },
        },
        updatedAt: new Date().toISOString(),
      }
      : batch));
    setUnmatchedRows((current) => current.filter((item) => item.id !== row.id));
    setManualMatches((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setManualMatchNames((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setUploadMessage(`${activeTab}: manually posted ${row.score} for ${row.name}.`);
  };
  const setVisibleWorksheetColumns = (columns: string[]) => {
    if (!selectedScoreBatch || activeTab === 'Data' || !activeWorksheet) return;
    setScoreBatches((current) => current.map((batch) => batch.id === selectedScoreBatch.id
      ? {
        ...batch,
        uploadedWorksheets: {
          ...(batch.uploadedWorksheets || {}),
          [activeTab]: { ...activeWorksheet, visibleColumns: columns },
        },
        updatedAt: new Date().toISOString(),
      }
      : batch));
  };
  const toggleWorksheetColumn = (column: string) => {
    setVisibleWorksheetColumns(visibleWorksheetColumns.includes(column)
      ? visibleWorksheetColumns.filter((item) => item !== column)
      : activeWorksheet?.columns.filter((item) => visibleWorksheetColumns.includes(item) || item === column) || []);
  };
  const getIndividualAverage = (record: DataRecord) => average(QUIZ_COLUMNS.map((column) => parseScore(selectedScoreBatch?.scores[record.id]?.[column])));
  const getGrowth = (record: DataRecord) => {
    const pre = parseScore(selectedScoreBatch?.scores[record.id]?.['Pre Test']);
    const post = parseScore(selectedScoreBatch?.scores[record.id]?.['Post Test']);
    return pre !== null && post !== null ? post - pre : null;
  };

  if (selectedScoreBatch && linkedContactBatch) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <button type="button" onClick={() => setSelectedScoreBatchId(null)} className="mb-3 flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to INTRO Scores
            </button>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600 text-white"><BarChart3 className="h-5 w-5" /></div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900">{selectedScoreBatch.name}</h1>
                <p className="mt-0.5 text-xs text-neutral-500">Scores from the generated groups in {linkedContactBatch.name}</p>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={deleteScoreBatch}>Delete batch</Button>
            <Button variant="primary" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} onClick={() => setIsEditing(false)}>Save scores</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200">
          <div className="flex flex-wrap gap-1">
            {(['Data', ...QUIZ_COLUMNS] as ScoreTab[]).map((tab) => (
              <button key={tab} type="button" onClick={() => { setActiveTab(tab); setUploadMessage(''); setShowColumnPicker(false); setUnmatchedRows([]); setManualMatches({}); setManualMatchNames({}); }} className={`border-b-2 px-3 py-2 text-xs font-medium ${activeTab === tab ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}>
                {tab}
              </button>
            ))}
          </div>
          {activeTab !== 'Data' && <label className="mb-2 flex cursor-pointer items-center gap-1.5 rounded-md bg-cyan-800 px-3 py-2 text-xs font-medium text-white hover:bg-cyan-900">
            <Upload className="h-3.5 w-3.5" /> Upload {activeTab} Excel
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleUpload(file); event.target.value = ''; }} />
          </label>}
        </div>
        {uploadMessage && <p className="text-right text-xs text-neutral-500">{uploadMessage}</p>}
        {activeTab !== 'Data' && unmatchedRows.length > 0 && (
          <section className="rounded-lg border border-amber-200 bg-amber-50/40 p-4">
            <h2 className="text-sm font-semibold text-neutral-900">Review unmatched names</h2>
            <p className="mt-1 text-xs text-neutral-500">Select the correct Contact Database person for each Excel row, then post the Total points manually.</p>
            <div className="mt-3 divide-y divide-amber-100 rounded-md border border-amber-200 bg-white">
              {unmatchedRows.map((row) => {
                const selectedRecordIds = Object.entries(manualMatches).filter(([rowId]) => rowId !== row.id).map(([, recordId]) => recordId);
                const contactRecords = Array.from(new Map(groups.flatMap((group) => group.records).map((record) => [record.id, record])).values());
                return (
                  <div key={row.id} className="grid gap-3 p-3 sm:grid-cols-[minmax(180px,1fr)_100px_minmax(220px,1fr)_auto] sm:items-center">
                    <div><p className="text-xs font-medium text-neutral-900">{row.name}</p><p className="mt-0.5 text-[11px] text-neutral-400">Excel name</p></div>
                    <div><p className="text-xs font-semibold text-neutral-900">{row.score}</p><p className="mt-0.5 text-[11px] text-neutral-400">Total points</p></div>
                    <input
                      list={`intro-contact-options-${row.id}`}
                      value={manualMatchNames[row.id] || ''}
                      onChange={(event) => {
                        const typedValue = event.target.value;
                        const matchingRecord = contactRecords.find((record) => getName(record).toLowerCase() === typedValue.trim().toLowerCase());
                        setManualMatchNames((current) => ({ ...current, [row.id]: typedValue }));
                        setManualMatches((current) => ({ ...current, [row.id]: matchingRecord?.id || '' }));
                      }}
                      placeholder="Type or select contact"
                      className="h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-xs text-neutral-700 focus:border-neutral-900 focus:outline-none"
                    />
                    <datalist id={`intro-contact-options-${row.id}`}>
                      {contactRecords.filter((record) => !selectedRecordIds.includes(record.id)).map((record) => <option key={record.id} value={getName(record)} />)}
                    </datalist>
                    <Button variant="primary" size="sm" onClick={() => postManualMatch(row)} disabled={!manualMatches[row.id]}>Post</Button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {activeTab !== 'Data' && !activeWorksheet ? (
          <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">Upload the {activeTab} Excel file to show its table.</div>
        ) : activeTab !== 'Data' && activeWorksheet ? (
          <section className="rounded-lg border border-neutral-200/80 bg-white shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">{activeTab} Excel results</h2>
                <p className="mt-0.5 text-xs text-neutral-500">{activeWorksheet.fileName} · {activeWorksheet.rows.length} rows</p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="primary" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} onClick={postScores}>Post scores</Button>
                <div className="relative">
                  <Button variant="outline" size="sm" leftIcon={<Columns3 className="h-3.5 w-3.5" />} onClick={() => setShowColumnPicker((current) => !current)}>
                    Columns ({visibleWorksheetColumns.length}/{activeWorksheet.columns.length})
                  </Button>
                {showColumnPicker && (
                  <div className="absolute right-0 z-20 mt-2 w-72 rounded-lg border border-neutral-200 bg-white p-3 shadow-lg">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
                      <span className="text-xs font-semibold text-neutral-900">Visible columns</span>
                      <div className="flex gap-2 text-[11px]">
                        <button type="button" onClick={() => setVisibleWorksheetColumns(activeWorksheet.columns)} className="font-medium text-cyan-700 hover:text-cyan-900">Select all</button>
                        <button type="button" onClick={() => setVisibleWorksheetColumns([])} className="font-medium text-neutral-500 hover:text-neutral-900">Clear</button>
                      </div>
                    </div>
                    <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                      {activeWorksheet.columns.map((column) => (
                        <label key={column} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50">
                          <input type="checkbox" checked={visibleWorksheetColumns.includes(column)} onChange={() => toggleWorksheetColumn(column)} className="mt-0.5 h-3.5 w-3.5 rounded border-neutral-300 accent-neutral-900" />
                          <span className="break-words">{column}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              {visibleWorksheetColumns.length > 0 ? <table className="w-full min-w-max text-left text-xs">
                <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                  <tr>{visibleWorksheetColumns.map((column) => <th key={column} className="whitespace-nowrap px-5 py-3 font-semibold">{column}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {activeWorksheet.rows.map((row, rowIndex) => <tr key={rowIndex}>{visibleWorksheetColumns.map((column) => <td key={column} className="whitespace-nowrap px-5 py-3.5 text-neutral-700">{row[column] || '-'}</td>)}</tr>)}
                </tbody>
              </table> : <div className="px-5 py-12 text-center text-xs text-neutral-500">No columns selected. Use the Columns button to show fields.</div>}
            </div>
          </section>
        ) : groups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">No generated groups are available in this INTRO contact batch.</div>
        ) : groups.map((group) => {
          const groupAverage = average(group.records.map(getIndividualAverage));
          const groupGrowth = average(group.records.map(getGrowth));
          return (
            <section key={group.id} className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
                <div><h2 className="text-sm font-semibold text-neutral-900">{group.name}</h2><p className="mt-0.5 text-xs text-neutral-500">{group.records.length} people</p></div>
                <div className="text-right text-xs text-neutral-500">Group Ave: <span className="font-semibold text-neutral-900">{formatValue(groupAverage)}</span> · Growth Ave: <span className="font-semibold text-neutral-900">{formatValue(groupGrowth)}</span></div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1120px] text-left text-xs">
                  <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400"><tr><th className="sticky left-0 bg-neutral-50 px-5 py-3 font-semibold">Name</th>{QUIZ_COLUMNS.map((column) => <th key={column} className="px-5 py-3 font-semibold">{column}</th>)}<th className="px-5 py-3 font-semibold">Ave</th><th className="px-5 py-3 font-semibold">GROWTH</th></tr></thead>
                  <tbody className="divide-y divide-neutral-100">{group.records.map((record) => <tr key={record.id}>
                    <td className="sticky left-0 bg-white px-5 py-3.5 font-medium text-neutral-900">{getName(record)}</td>
                    {QUIZ_COLUMNS.map((column) => <td key={column} className="px-5 py-3.5 text-neutral-700">{selectedScoreBatch.scores[record.id]?.[column] || '-'}</td>)}
                      <td className="px-5 py-3.5 font-medium text-neutral-700">{formatValue(getIndividualAverage(record))}</td>
                      <td className="px-5 py-3.5 font-medium text-neutral-700">{formatValue(getGrowth(record))}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">INTRO Workspace</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">Scores</h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">Create a score batch from generated groups in an INTRO Contact Database batch.</p>
        </div>
        <div>
          <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setShowAddBatch(true)}>Add score batch</Button>
        </div>
      </header>
      {showAddBatch && (
        <section className="paper-sheet p-5">
          <h2 className="text-sm font-semibold text-[#161614]">Add INTRO score batch</h2>
          <p className="mt-1 text-xs text-[#57554F]">Select an INTRO Contact Database batch with generated groups.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <select value={selectedContactBatchId} onChange={(event) => setSelectedContactBatchId(event.target.value)} className="h-9 min-w-72 rounded-md border border-[#E6E4DF] bg-white px-3 text-xs text-[#161614] focus:border-[#161614] focus:outline-none">
              <option value="">Select contact database</option>
              {availableContactBatches.map((batch) => <option key={batch.id} value={batch.id}>{batch.name} ({batch.groups?.length || 0} groups)</option>)}
            </select>
            <Button variant="primary" size="sm" onClick={createScoreBatch} disabled={!selectedContactBatchId}>Create score batch</Button>
            <Button variant="ghost" size="sm" onClick={() => setShowAddBatch(false)}>Cancel</Button>
          </div>
        </section>
      )}
      {(() => {
        const yearMap = new Map<number, IntroScoreBatch[]>();
        scoreBatches.forEach((batch) => {
          const y = getBatchYear(batch);
          yearMap.set(y, [...(yearMap.get(y) || []), batch]);
        });
        const yearSummaries: YearFolderSummary[] = Array.from(yearMap.entries()).map(([year, items]) => ({
          year,
          count: items.length,
          latestUpdatedAt: items.reduce<string | undefined>((latest, item) => (
            !latest || item.updatedAt > latest ? item.updatedAt : latest
          ), undefined),
        }));
        const visibleScoreBatches = selectedYear !== null
          ? scoreBatches.filter((batch) => getBatchYear(batch) === selectedYear)
          : [];
        return (
          <YearFolderView
            storageKey="dms_intro_scores_year_folders"
            sectionTitle="INTRO score folders by year"
            sectionDescription="Select a year folder to inspect score batches from generated groups."
            itemLabelSingular="score batch"
            itemLabelPlural="score batches"
            summaries={yearSummaries}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {visibleScoreBatches.map((batch) => (
                <button
                  key={batch.id}
                  type="button"
                  onClick={() => setSelectedScoreBatchId(batch.id)}
                  className="paper-sheet group flex min-h-[180px] flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors">
                      <Gauge className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
                  </div>
                  <h3 className="mt-6 text-sm font-semibold text-[#161614]">{batch.name}</h3>
                  <p className="mt-1 text-xs text-[#57554F]">{batch.description}</p>
                  <div className="mt-auto flex items-center justify-between border-t border-[#F0EFEA] pt-3.5 text-[11px] text-[#85827A] tabular-nums">
                    <span>{getBatchYear(batch)}</span>
                    <span>Updated {formatDateTime(batch.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
            {visibleScoreBatches.length === 0 && (
              <div className="rounded-lg border border-dashed border-[#D2CFC8] bg-white px-5 py-14 text-center text-xs text-[#57554F]">
                No INTRO score batches in {selectedYear} yet. Add one from a Contact Database batch.
              </div>
            )}
          </YearFolderView>
        );
      })()}
    </div>
  );
};
