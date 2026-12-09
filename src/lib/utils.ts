import Papa from 'papaparse';
import * as XLSX from '@e965/xlsx';

// Scores are keyed by record ID, so IDs must never collide.
export const createRecordId = () =>
  `REC-${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint32Array(2)), (value) => value.toString(36)).join('')}`;

export function cn(...classes: (string | boolean | undefined | null | { [key: string]: boolean })[]): string {
  const result: string[] = [];

  for (const item of classes) {
    if (!item) continue;
    if (typeof item === 'string') {
      result.push(item);
    } else if (typeof item === 'object') {
      for (const key in item) {
        if (item[key]) {
          result.push(key);
        }
      }
    }
  }

  return result.join(' ');
}

export function formatCurrency(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(dateString: string): string {
  if (!dateString) return '-';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString: string): string {
  if (!dateString) return '-';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-';
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '-';
  }
}

export function migrateLegacyTimestamp(dateString: string): string {
  return dateString && !isNaN(new Date(dateString).getTime())
    ? dateString
    : new Date().toISOString();
}

export function generateId(prefix: string = 'id'): string {
  return `${prefix}_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString(36)}`;
}

export function toUrlSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'batch';
}

export function getBatchSlugFromPath(basePath: string): string | null {
  const prefix = `${basePath}/`;
  return window.location.pathname.startsWith(prefix)
    ? window.location.pathname.slice(prefix.length).split('/')[0] || null
    : null;
}

export function getBatchTabFromPath(basePath: string): string | null {
  const prefix = `${basePath}/`;
  return window.location.pathname.startsWith(prefix)
    ? window.location.pathname.slice(prefix.length).split('/')[1] || null
    : null;
}

export function updateBatchPath(basePath: string, batchName?: string, tabName?: string, replace = false): void {
  const path = batchName
    ? `${basePath}/${toUrlSlug(batchName)}${tabName ? `/${toUrlSlug(tabName)}` : ''}`
    : basePath;
  if (window.location.pathname === path) return;
  window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
}

export function maskApiKey(key: string): string {
  if (!key || key.length < 8) return '••••••••••••';
  const prefix = key.slice(0, 4);
  const suffix = key.slice(-3);
  return `${prefix}${'•'.repeat(Math.min(key.length - 7, 16))}${suffix}`;
}

export const DEFAULT_CONTACT_COLUMNS = [
  'Id',
  'Agency',
  'Email Address',
  'Mobile or Viber Number',
  'Designation (Please do not abbreviate)',
  'Office/Division (Please do not abbreviate)',
  'Name (Given Name/s, Middle Initial, Last Name)',
] as const;

const DEFAULT_CONTACT_COLUMN_ALIASES: Record<string, string[]> = {
  Id: ['id', 'identifier', 'recordid'],
  Agency: ['agency', 'agencyname', 'governmentagency'],
  'Email Address': ['emailaddress', 'email', 'contactemail'],
  'Mobile or Viber Number': ['mobileorvibernumber', 'mobile', 'mobilenumber', 'vibernumber', 'phonenumber', 'telephone'],
  'Designation (Please do not abbreviate)': ['designationpleasedonotabbreviate', 'designation', 'position', 'title'],
  'Office/Division (Please do not abbreviate)': ['officedivisionpleasedonotabbreviate', 'officedivision', 'office', 'division'],
  'Name (Given Name/s, Middle Initial, Last Name)': ['namegivennamesmiddleinitiallastname', 'name', 'fullname', 'contactname', 'respondent'],
};

export function parseSpreadsheetFile(file: File): Promise<{ data: any[]; errors: any[] }> {
  const isExcelFile = /\.(xlsx|xls)$/i.test(file.name);
  const normalizeHeader = (header: string) => header.trim().toLowerCase().replace(/\s+/g, '_');
  const normalizeRows = (rows: Record<string, unknown>[]) => rows.map((row) => {
    const originalFields = Object.entries(row).reduce<Record<string, string>>((fields, [header, value]) => {
      fields[header.trim()] = value == null ? '' : String(value);
      return fields;
    }, {});
    const fieldsByNormalizedHeader = Object.entries(originalFields).reduce<Record<string, string>>((fields, [header, value]) => {
      fields[header.replace(/[^a-z0-9]/gi, '').toLowerCase()] = value;
      return fields;
    }, {});
    const contactFields = DEFAULT_CONTACT_COLUMNS.reduce<Record<string, string>>((fields, column) => {
      const value = DEFAULT_CONTACT_COLUMN_ALIASES[column]
        .map((alias) => fieldsByNormalizedHeader[alias])
        .find((candidate) => candidate !== undefined) || '';
      fields[column] = value;
      return fields;
    }, {});
    const normalized = Object.entries(row).reduce<Record<string, unknown>>((result, [header, value]) => {
      result[normalizeHeader(header)] = value;
      return result;
    }, {});

    return {
      ...normalized,
      __originalFields: { ...contactFields, ...originalFields },
    };
  });

  if (isExcelFile) {
    return file.arrayBuffer().then((buffer) => {
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

      if (!firstSheet) {
        return { data: [], errors: [] };
      }

      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      return { data: normalizeRows(rows), errors: [] };
    });
  }

  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        resolve({
          data: normalizeRows(results.data as Record<string, unknown>[]),
          errors: results.errors,
        });
      },
      error: (err) => {
        reject(err);
      },
    });
  });
}

export function getBatchYear(batch: { year?: number | null; updatedAt?: string }): number {
  const explicitYear = Number(batch.year);
  if (Number.isInteger(explicitYear) && explicitYear >= 2000 && explicitYear <= 2100) {
    return explicitYear;
  }
  if (batch.updatedAt) {
    const parsed = new Date(batch.updatedAt);
    if (!Number.isNaN(parsed.getTime())) {
      const year = parsed.getFullYear();
      if (year >= 2000 && year <= 2100) {
        return year;
      }
    }
  }
  return new Date().getFullYear();
}
