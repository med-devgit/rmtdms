import React, { useState, useRef } from 'react';
import { DataRecord, ImportPreviewItem, RecordCategory, RecordStatus, PriorityLevel } from '../types';
import { Button } from '../components/common/Button';
import { useToast } from '../context/ToastContext';
import { DEFAULT_CONTACT_COLUMNS, createRecordId, parseSpreadsheetFile } from '../lib/utils';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  ArrowRight,
  Trash2,
  FileCheck,
  RotateCcw,
} from 'lucide-react';

export interface ImportsPageProps {
  onImportRecords: (newRecords: DataRecord[]) => void;
  onNavigate: (page: string) => void;
  existingRecords?: DataRecord[];
}

const normalizeIdentityValue = (value: string) => value
  .replace(/[\u200B-\u200D\uFEFF]/g, '')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

const normalizePhone = (value: string) => value.replace(/\D/g, '').slice(-10);
const normalizeFieldName = (value: string) => value.replace(/[^a-z0-9]/gi, '').toLowerCase();

const getIdentityValues = (record: Pick<DataRecord, 'name' | 'email' | 'customFields'>) => {
  const fields = Object.entries(record.customFields || {}).reduce<Record<string, string>>((result, [key, value]) => {
    result[normalizeFieldName(key)] = String(value || '');
    return result;
  }, {});
  const valueFor = (aliases: string[]) => aliases.map((alias) => fields[normalizeFieldName(alias)]).find(Boolean) || '';
  const valueMatching = (match: (fieldName: string) => boolean) => Object.entries(fields).find(([fieldName, value]) => match(fieldName) && value)?.[1] || '';
  const name = valueFor(['name', 'fullname', 'contactname', 'respondent']) || valueMatching((fieldName) => fieldName.includes('name')) || record.name;
  const email = valueFor(['email', 'emailaddress', 'contactemail']) || valueMatching((fieldName) => fieldName.includes('email')) || record.email;
  const phone = valueFor(['mobile', 'mobilenumber', 'phonenumber', 'telephone', 'contactnumber', 'mobileorvibernumber']) || valueMatching((fieldName) => /mobile|phone|telephone|viber|contactnumber/.test(fieldName));
  const identifier = valueFor(['id', 'employeeid', 'employee number', 'personid', 'staffid', 'registrationnumber']) || valueMatching((fieldName) => /employee|personid|staff|registration|(^|number)id/.test(fieldName));

  return {
    name: normalizeIdentityValue(name),
    email: normalizeIdentityValue(email).match(/[\w.!#$%&'*+/=?^_`{|}~-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] || '',
    phone: normalizePhone(phone),
    identifier: normalizeIdentityValue(identifier),
  };
};

const getDuplicateReasons = (
  candidate: Pick<DataRecord, 'name' | 'email' | 'customFields'>,
  other: Pick<DataRecord, 'name' | 'email' | 'customFields'>,
) => {
  const candidateValues = getIdentityValues(candidate);
  const otherValues = getIdentityValues(other);
  const reasons: string[] = [];
  if (candidateValues.email && candidateValues.email === otherValues.email) reasons.push('same email');
  if (candidateValues.name && candidateValues.name === otherValues.name) reasons.push('same name');
  if (candidateValues.phone && candidateValues.phone.length >= 7 && candidateValues.phone === otherValues.phone) reasons.push('same phone');
  if (candidateValues.identifier && candidateValues.identifier === otherValues.identifier) reasons.push('same ID');
  return reasons;
};

export const ImportsPage: React.FC<ImportsPageProps> = ({ onImportRecords, onNavigate, existingRecords = [] }) => {
  const { success, error, info } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parsedRows, setParsedRows] = useState<ImportPreviewItem[]>([]);
  const [importStatus, setImportStatus] = useState<'idle' | 'preview' | 'completed'>('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastImportedCount, setLastImportedCount] = useState(0);
  const [selectedDuplicateIds, setSelectedDuplicateIds] = useState<Set<string>>(new Set());

  // Validate a row
  const validateRow = (row: any, index: number): { isValid: boolean; errors: Record<string, string>; formatted: ImportPreviewItem } => {
    const sku = String(row.sku || row.id || row.item_code || `SKU-IMP-${Math.floor(1000 + Math.random() * 9000)}`).trim();
    const name = String(row.name || row.full_name || row.contact_name || row.respondent || row.product_name || row.item_name || `Imported Record ${index + 1}`).trim();
    const category = String(row.category || 'Software').trim();
    const customer = String(row.customer || row.account || row.client || '').trim();
    const email = String(row.email || row.contact_email || '').trim();
    const status = String(row.status || 'Active').trim();
    const priority = String(row.priority || 'Medium').trim();

    const priceValue = row.price ?? row.unit_price;
    const priceRaw = String(priceValue ?? '0').replace(/[^0-9.]/g, '');
    const price = parseFloat(priceRaw);

    const stockValue = row.stock ?? row.quantity;
    const stockRaw = String(stockValue ?? '0').replace(/[^0-9]/g, '');
    const stock = parseInt(stockRaw, 10);
    const customFields = row.__originalFields || {};

    return {
      isValid: true,
      errors: {},
      formatted: {
        _rowId: `imp_row_${index}_${Date.now()}`,
        _isValid: true,
        _errors: {},
        sku,
        name: name || 'Untitled Record',
        category,
        price: isNaN(price) ? 0 : price,
        stock: isNaN(stock) ? 0 : stock,
        status: status || 'Active',
        priority: priority || 'Medium',
        customer,
        email,
        customFields,
      },
    };
  };

  const handleProcessFile = async (uploadedFile: File) => {
    if (!uploadedFile.name.match(/\.(xlsx|xls|csv)$/i)) {
      error('Unsupported file format', 'Please upload a valid .xlsx, .xls, or .csv spreadsheet file.');
      return;
    }

    setFile(uploadedFile);
    setIsParsing(true);

    try {
      const { data: rawRows } = await parseSpreadsheetFile(uploadedFile);

      if (rawRows.length === 0) {
        error('Empty file', 'The uploaded file does not contain any valid rows.');
        setIsParsing(false);
        return;
      }

      const previewRows = rawRows.map((row, idx) => validateRow(row, idx).formatted);
      const duplicateRows = previewRows.map((row, rowIndex) => {
        const matchingExisting = existingRecords.flatMap((record) => getDuplicateReasons(row, record));
        const matchingUpload = previewRows
          .filter((_, otherIndex) => otherIndex !== rowIndex)
          .flatMap((otherRow) => getDuplicateReasons(row, otherRow));
        return {
          ...row,
          _duplicateReasons: Array.from(new Set([...matchingExisting, ...matchingUpload])),
        };
      });

      setParsedRows(duplicateRows);
      setSelectedDuplicateIds(new Set());
      setImportStatus('preview');
      success(
        'File parsed successfully',
        `Analyzed ${previewRows.length} rows from ${uploadedFile.name}.`
      );
    } catch (err: any) {
      error('Parsing failed', err.message || 'Unable to parse spreadsheet. Please verify file columns.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleProcessFile(e.dataTransfer.files[0]);
    }
  };

  const handleRemoveRow = (rowId: string) => {
    setParsedRows((prev) => prev.filter((r) => r._rowId !== rowId));
  };

  const handleDuplicateSelection = (rowId: string) => {
    setSelectedDuplicateIds((current) => {
      const next = new Set(current);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const handleRemoveSelectedDuplicates = () => {
    setParsedRows((prev) => prev.filter((row) => !selectedDuplicateIds.has(row._rowId)));
    setSelectedDuplicateIds(new Set());
  };

  const handleCommitImport = () => {
    const validRows = parsedRows.filter((r) => r._isValid);
    if (validRows.length === 0) {
      error('No rows to import', 'Upload a spreadsheet with at least one row.');
      return;
    }

    setIsSubmitting(true);

    const newRecords: DataRecord[] = validRows.map((row) => ({
      id: createRecordId(),
      sku: row.sku,
      name: row.name,
      category: (row.category as RecordCategory) || 'Software',
      price: Number(row.price) || 0,
      stock: Number(row.stock) || 0,
      status: (row.status as RecordStatus) || 'Active',
      priority: (row.priority as PriorityLevel) || 'Medium',
      customer: row.customer,
      email: row.email,
      tags: ['Imported', 'Spreadsheet'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      notes: `Imported via spreadsheet ${file?.name || 'batch'}.`,
      customFields: row.customFields,
    }));

    setTimeout(() => {
      onImportRecords(newRecords);
      setLastImportedCount(newRecords.length);
      setIsSubmitting(false);
      setImportStatus('completed');
      success(
        'Import Completed Successfully',
        `Committed ${newRecords.length} records into storage.`
      );
    }, 300);
  };

  const handleReset = () => {
    setFile(null);
    setParsedRows([]);
    setSelectedDuplicateIds(new Set());
    setImportStatus('idle');
  };

  const validCount = parsedRows.length;
  const duplicateRows = parsedRows.filter((row) => row._duplicateReasons?.length);
  const nonDuplicateRows = parsedRows.filter((row) => !row._duplicateReasons?.length);
  const duplicateCount = duplicateRows.length;
  const selectedDuplicateCount = selectedDuplicateIds.size;
  const previewColumns = parsedRows.length > 0
    ? [...DEFAULT_CONTACT_COLUMNS, ...Object.keys(parsedRows[0].customFields || {}).filter((column) => !DEFAULT_CONTACT_COLUMNS.includes(column as typeof DEFAULT_CONTACT_COLUMNS[number]))]
    : [...DEFAULT_CONTACT_COLUMNS];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 tracking-tight">
            Contact Batch Upload
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Upload an Excel or CSV file and import its original columns into this contact batch.
          </p>
        </div>
      </div>

      {/* Step 1: Upload Dropzone (When idle) */}
      {importStatus === 'idle' && (
        <div className="bg-white rounded-lg border border-neutral-200/80 shadow-xs p-6 sm:p-8 space-y-6">
          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
              dragActive
                ? 'border-neutral-900 bg-neutral-100/50'
                : 'border-neutral-300 hover:border-neutral-400 bg-neutral-50/50 hover:bg-neutral-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleProcessFile(e.target.files[0]);
                }
              }}
            />

            <div className="w-10 h-10 rounded-lg bg-neutral-900 text-white flex items-center justify-center mb-3 shadow-xs">
              <UploadCloud className="w-5 h-5" />
            </div>

            <h3 className="text-sm font-semibold text-neutral-900">
              Drag and drop spreadsheet file to parse & ingest
            </h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm">
              Supports Excel (.xlsx, .xls) and standard CSV files up to 25MB.
            </p>

            <div className="mt-4">
              <Button variant="primary" size="sm" isLoading={isParsing}>
                Select Spreadsheet File
              </Button>
            </div>
          </div>

        </div>
      )}

      {/* Step 2: Spreadsheet Preview */}
      {importStatus === 'preview' && (
        <div className="bg-white rounded-lg border border-neutral-200/80 shadow-xs p-5 space-y-4">
          {/* File summary & Action Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-neutral-50 rounded-lg border border-neutral-200">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-md bg-neutral-900 text-white flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-xs text-neutral-900">{file?.name}</span>
                  <span className="text-[11px] text-neutral-500">
                    [{(file ? file.size / 1024 : 0).toFixed(1)} KB]
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs mt-0.5">
                  <span className="text-emerald-700 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {validCount} uploaded valid rows
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleReset}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleCommitImport}
                isLoading={isSubmitting}
                disabled={validCount === 0}
                leftIcon={<FileCheck className="w-3.5 h-3.5" />}
              >
                Ingest {validCount} Record{validCount !== 1 ? 's' : ''}
              </Button>
            </div>
          </div>

          {duplicateCount > 0 && (
            <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold">{duplicateCount} possible duplicate submission{duplicateCount !== 1 ? 's' : ''} found</p>
                <p className="mt-0.5 text-amber-800">Duplicates are separated below. Select only the submissions you want to remove.</p>
              </div>
              <Button variant="outline" size="sm" onClick={handleRemoveSelectedDuplicates} disabled={selectedDuplicateCount === 0}>
                Remove selected ({selectedDuplicateCount})
              </Button>
            </div>
          )}

          {nonDuplicateRows.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-900">Non-duplicate data ({nonDuplicateRows.length})</h2>
                <span className="text-[11px] text-emerald-700">Ready to ingest</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
                <table className="w-full min-w-max border-collapse text-left text-xs">
                  <thead className="border-b border-neutral-200 bg-neutral-50/60 text-neutral-600">
                    <tr>
                      <th className="w-12 px-3 py-2.5 font-semibold text-neutral-700">#</th>
                      {previewColumns.map((column) => <th key={column} className="px-3 py-2.5 font-semibold text-neutral-700">{column}</th>)}
                      <th className="w-12 px-3 py-2.5 text-right font-semibold text-neutral-700">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {nonDuplicateRows.map((row) => (
                      <tr key={row._rowId} className="transition-colors hover:bg-neutral-50/60">
                        <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-400">{parsedRows.indexOf(row) + 1}</td>
                        {previewColumns.map((column) => <td key={column} className="px-3 py-2.5 text-neutral-600">{row.customFields?.[column] || '-'}</td>)}
                        <td className="px-3 py-2.5 text-right">
                          <button type="button" onClick={() => handleRemoveRow(row._rowId)} className="rounded p-1 text-neutral-400 transition-colors hover:text-rose-600" title="Remove row">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {duplicateRows.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-amber-900">Duplicate submissions ({duplicateRows.length})</h2>
                <span className="text-[11px] text-amber-700">Choose rows to remove</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                <table className="w-full min-w-max border-collapse text-left text-xs">
                  <thead className="border-b border-amber-200 bg-amber-50 text-amber-900">
                    <tr>
                      <th className="w-20 px-3 py-2.5 font-semibold">Remove</th>
                      <th className="w-12 px-3 py-2.5 font-semibold">#</th>
                      {previewColumns.map((column) => <th key={column} className="px-3 py-2.5 font-semibold">{column}</th>)}
                      <th className="px-3 py-2.5 text-right font-semibold">Match</th>
                      <th className="w-12 px-3 py-2.5" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {duplicateRows.map((row) => (
                      <tr key={row._rowId} className="bg-amber-50/60 transition-colors hover:bg-amber-50">
                        <td className="px-3 py-2.5">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-900">
                            <input type="checkbox" checked={selectedDuplicateIds.has(row._rowId)} onChange={() => handleDuplicateSelection(row._rowId)} className="h-3.5 w-3.5 accent-amber-700" />
                            Remove
                          </label>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-amber-700">{parsedRows.indexOf(row) + 1}</td>
                        {previewColumns.map((column) => <td key={column} className="px-3 py-2.5 text-neutral-700">{row.customFields?.[column] || '-'}</td>)}
                        <td className="px-3 py-2.5 text-right text-[11px] font-medium text-amber-800">{row._duplicateReasons?.join(', ')}</td>
                        <td className="px-3 py-2.5 text-right">
                          <button type="button" onClick={() => handleRemoveRow(row._rowId)} className="rounded p-1 text-amber-600 transition-colors hover:text-rose-600" title="Remove row">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Step 3: Completed View */}
      {importStatus === 'completed' && (
        <div className="bg-white rounded-lg border border-neutral-200/80 shadow-xs p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-neutral-900">
            Batch Import Successful
          </h2>
          <p className="text-xs text-neutral-500 max-w-md mx-auto leading-relaxed">
            {lastImportedCount} records were committed into application storage.
          </p>

          <div className="flex items-center justify-center gap-3 pt-3">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={handleReset}
            >
              Import Another File
            </Button>
            <Button
              variant="primary"
              size="sm"
              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              onClick={() => onNavigate('dashboard')}
            >
              Go to Overview
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
