import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Columns3, Database, Download, FileSpreadsheet, FileText, Pencil, Plus, RefreshCw, Save, Trash2, Users, Wand2, X } from 'lucide-react';
import Papa from 'papaparse';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ContactBatchNotesModal, getBatchDuplicateEntries } from '../components/common/ContactBatchNotesModal';
import { YearFolderView, YearFolderSummary } from '../components/common/YearFolderView';
import { ImportsPage } from './ImportsPage';
import { ContactBatch, ContactGroup, DataRecord, GroupRecordStatus } from '../types';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_CONTACT_COLUMNS, createRecordId, formatDateTime, getBatchSlugFromPath, getBatchTabFromPath, getBatchYear, migrateLegacyTimestamp, toUrlSlug, updateBatchPath } from '../lib/utils';

const initialBatches: ContactBatch[] = [];

const BATCHES_STORAGE_KEY = 'dms_contact_batches_v2';
const HIDDEN_COLUMNS_STORAGE_KEY = 'dms_hidden_columns_v1';

const loadBatches = (storageKey = BATCHES_STORAGE_KEY): ContactBatch[] => {
  try {
    const saved = localStorage.getItem(storageKey);
    const parsed = saved ? JSON.parse(saved) as ContactBatch[] : initialBatches;
    const actualBatches = parsed.filter((batch) => !['batch-enterprise', 'batch-vendors', 'batch-community'].includes(batch.id));
    return actualBatches.map((batch) => ({ ...batch, updatedAt: migrateLegacyTimestamp(batch.updatedAt) }));
  } catch {
    return initialBatches;
  }
};

const loadHiddenColumns = (batchId: string, storageKey = HIDDEN_COLUMNS_STORAGE_KEY): string[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Array.isArray(saved[batchId]) ? saved[batchId] : [];
  } catch {
    return [];
  }
};

const saveHiddenColumns = (batchId: string, columns: string[], storageKey = HIDDEN_COLUMNS_STORAGE_KEY) => {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
    saved[batchId] = columns;
    localStorage.setItem(storageKey, JSON.stringify(saved));
  } catch {
  }
};

const getSingleEmail = (value: string) => value.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i)?.[0] || value.trim();
const normalizeGroupValue = (value: string) => value
  .trim()
  .replace(/[\/|_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .toLowerCase();
const getContactEmail = (record: DataRecord) => {
  const importedEmails = Object.entries(record.customFields || {})
    .filter(([key]) => key.replace(/[^a-z0-9]/gi, '').toLowerCase().includes('email'))
    .map(([, value]) => getSingleEmail(value))
    .find((value) => /@/.test(value));
  return importedEmails || getSingleEmail(record.email);
};
const normalizeUsernamePart = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '');
const splitContactName = (fullName: string) => {
  const nameParts = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const middleInitialIndex = nameParts.findIndex((part, index) => index > 0 && index < nameParts.length - 1 && /^[A-Za-z]\.?$/.test(part));
  const firstNameParts = middleInitialIndex >= 0 ? nameParts.slice(0, middleInitialIndex) : nameParts.slice(0, 1);
  const lastNameParts = middleInitialIndex >= 0 ? nameParts.slice(middleInitialIndex + 1) : nameParts.slice(1);
  return {
    firstname: firstNameParts.join(' '),
    lastname: lastNameParts.join(' '),
  };
};
const getBatchCohort = (batchName: string) => {
  const batchNumber = batchName.match(/\bbatch\s*(\d+)\b/i)?.[1];
  return batchNumber ? `B${batchNumber.padStart(2, '0')}` : '';
};

export interface PrismContactDatabasePageProps {
  onImportRecords?: (records: DataRecord[]) => void | Promise<void>;
  basePath?: string;
  storageKey?: string;
  useRemoteStorage?: boolean;
  workspaceLabel?: string;
  enableMoodleSync?: boolean;
  hiddenColumnsStorageKey?: string;
}

export const PrismContactDatabasePage: React.FC<PrismContactDatabasePageProps> = ({
  onImportRecords,
  basePath = '/prism/contact-database',
  storageKey = BATCHES_STORAGE_KEY,
  useRemoteStorage = true,
  workspaceLabel = 'PRISM workspace',
  enableMoodleSync = true,
  hiddenColumnsStorageKey = HIDDEN_COLUMNS_STORAGE_KEY,
}) => {
  const { user } = useAuth();
  const [batches, setBatches] = useState<ContactBatch[]>(() => loadBatches(storageKey));
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [showImporter, setShowImporter] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualContact, setManualContact] = useState({
    name: '',
    email: '',
    sex: '',
    office: '',
    position: '',
    mobile: '',
  });
  const [batchesLoaded, setBatchesLoaded] = useState(false);
  const [isEditingBatch, setIsEditingBatch] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showBatchNotes, setShowBatchNotes] = useState(false);
  const [manualRecordToDelete, setManualRecordToDelete] = useState<DataRecord | null>(null);
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [activeDetailTab, setActiveDetailTab] = useState<'records' | 'groups'>('records');
  const [isSavingGroups, setIsSavingGroups] = useState(false);
  const [groupsSaved, setGroupsSaved] = useState(false);
  const [showGroupGenerator, setShowGroupGenerator] = useState(false);
  const [groupCount, setGroupCount] = useState('2');
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [showDuplicateGroupError, setShowDuplicateGroupError] = useState(false);
  const [groupMode, setGroupMode] = useState<'generated' | 'manual'>('generated');
  const [manualGroupRecordIds, setManualGroupRecordIds] = useState<string[][]>([]);
  const [manualGroupEmails, setManualGroupEmails] = useState<string[]>([]);
  const [manualSelectionMode, setManualSelectionMode] = useState<'contacts' | 'emails'>('contacts');
  const [moodleEnrolledEmails, setMoodleEnrolledEmails] = useState<Set<string>>(new Set());
  const [isSyncingMoodle, setIsSyncingMoodle] = useState(false);
  const [moodleSyncError, setMoodleSyncError] = useState('');
  const [moodleSyncVersion, setMoodleSyncVersion] = useState(0);
  const lastSavedBatchesRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(batches));
    if (!useRemoteStorage || !batchesLoaded) return;

    const timer = window.setTimeout(() => {
      const changedBatches = batches.filter((batch) => {
        const serialized = JSON.stringify(batch);
        return lastSavedBatchesRef.current.get(batch.id) !== serialized;
      });
      if (!changedBatches.length) return;

      void Promise.all(
        changedBatches.map(async (batch) => {
          const serialized = JSON.stringify(batch);
          await api.saveBatch(batch);
          lastSavedBatchesRef.current.set(batch.id, serialized);
        }),
      ).catch(() => undefined);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [batches, batchesLoaded, storageKey, useRemoteStorage]);

  useEffect(() => {
    if (!useRemoteStorage) {
      setBatchesLoaded(true);
      return;
    }
    api.getBatches()
      .then((savedBatches) => {
        if (savedBatches.length > 0) {
          const normalized = savedBatches.map((batch) => ({
            ...batch,
            updatedAt: migrateLegacyTimestamp(batch.updatedAt),
          }));
          lastSavedBatchesRef.current = new Map(
            normalized.map((batch) => [batch.id, JSON.stringify(batch)]),
          );
          setBatches(normalized);
        }
      })
      .catch(() => undefined)
      .finally(() => setBatchesLoaded(true));
  }, [useRemoteStorage]);

  useEffect(() => {
    const restoreBatchFromPath = () => {
      const slug = getBatchSlugFromPath(basePath);
      const batch = slug ? batches.find((item) => toUrlSlug(item.name) === slug) : undefined;
      setSelectedBatchId(batch?.id || null);
      if (batch) {
        setActiveDetailTab(getBatchTabFromPath(basePath) === 'groups' ? 'groups' : 'records');
      }
    };
    restoreBatchFromPath();
    window.addEventListener('popstate', restoreBatchFromPath);
    return () => window.removeEventListener('popstate', restoreBatchFromPath);
  }, [batches, basePath]);

  const openBatch = (batch: ContactBatch) => {
    setSelectedBatchId(batch.id);
    setActiveDetailTab('records');
    updateBatchPath(basePath, batch.name, 'records');
  };

  const closeBatch = () => {
    setSelectedBatchId(null);
    updateBatchPath(basePath);
  };

  const selectedBatch = batches.find((batch) => batch.id === selectedBatchId);
  const totalContacts = batches.reduce((total, batch) => total + batch.records.length, 0);
  const customColumns: string[] = selectedBatch
    ? Array.from(new Set(selectedBatch.records.flatMap((record) => Object.keys(record.customFields || {}))))
    : [];
  const hasUploadedColumns = customColumns.length > 0;
  const tableColumns = hasUploadedColumns
    ? [...DEFAULT_CONTACT_COLUMNS, ...customColumns.filter((column) => !DEFAULT_CONTACT_COLUMNS.includes(column as typeof DEFAULT_CONTACT_COLUMNS[number]) && column.replace(/[^a-z0-9]/gi, '').toLowerCase() !== 'status'), 'Status']
    : ['Contact', 'Organization', 'Email', 'Category', 'Status'];
  const visibleColumns = tableColumns.filter((column) => !hiddenColumns.includes(column));
  const generatedGroups = selectedBatch?.groups || [];
  const pageCount = Math.max(1, Math.ceil((selectedBatch?.records.length || 0) / pageSize));
  const paginatedRecords = selectedBatch?.records.slice((currentPage - 1) * pageSize, currentPage * pageSize) || [];

  useEffect(() => {
    if (!selectedBatch) {
      setHiddenColumns([]);
    } else {
      const savedColumns = loadHiddenColumns(selectedBatch.id, hiddenColumnsStorageKey);
      setHiddenColumns(savedColumns.length > 0 ? savedColumns : selectedBatch.hiddenColumns || []);
    }
    setShowColumnMenu(false);
    setIsEditingBatch(false);
    setCurrentPage(1);
    setShowGroupGenerator(false);
    setGroupNames([]);
    setManualGroupEmails([]);
    const pathTab = getBatchTabFromPath(basePath);
    setActiveDetailTab(pathTab === 'groups' ? 'groups' : 'records');
    setGroupsSaved(false);
  }, [selectedBatchId, basePath, hiddenColumnsStorageKey]);

  useEffect(() => {
    setCurrentPage(1);
  }, [pageSize]);

  const handleImportedRecords = async (records: DataRecord[]) => {
    if (!selectedBatchId) return;
    setBatches((current) =>
      current.map((batch) =>
        batch.id === selectedBatchId ? { ...batch, records: [...records, ...batch.records], updatedAt: new Date().toISOString() } : batch
      )
    );
    if (useRemoteStorage && onImportRecords) {
      await onImportRecords(records);
    }
    setShowImporter(false);
  };

  const handleManualContactChange = (field: keyof typeof manualContact, value: string) => {
    setManualContact((current) => ({ ...current, [field]: value }));
  };

  const handleAddManualContact = async () => {
    if (!selectedBatch || !manualContact.name.trim()) return;
    const now = new Date().toISOString();
    const newRecord: DataRecord = {
      id: createRecordId(),
      sku: `MANUAL-${Date.now()}`,
      name: manualContact.name.trim(),
      category: 'Consulting',
      price: 0,
      stock: 0,
      status: 'Active',
      priority: 'Medium',
      customer: manualContact.office.trim(),
      email: manualContact.email.trim(),
      tags: ['Manual'],
      createdAt: now,
      updatedAt: now,
      notes: 'Added manually to the contact batch.',
      customFields: {
        Name: manualContact.name.trim(),
        'Email Address': manualContact.email.trim(),
        Sex: manualContact.sex.trim(),
        Office: manualContact.office.trim(),
        Position: manualContact.position.trim(),
        'Mobile Number': manualContact.mobile.trim(),
      },
    };
    await handleImportedRecords([newRecord]);
    setManualContact({ name: '', email: '', sex: '', office: '', position: '', mobile: '' });
    setShowManualEntry(false);
  };

  const handleAddBatch = () => {
    const targetYear = selectedYear ?? new Date().getFullYear();
    const newBatch: ContactBatch = {
      id: `batch-${Date.now()}`,
      name: `New Contact Batch ${batches.length + 1}`,
      description: 'A new contact collection ready for import',
      owner: user?.name || 'Unassigned',
      updatedAt: new Date().toISOString(),
      year: targetYear,
      accent: 'bg-[#0f766e]',
      records: [],
    };
    setSelectedYear(targetYear);
    setBatches((current) => [newBatch, ...current]);
    openBatch(newBatch);
  };

  const handleStartEditing = () => {
    if (!selectedBatch) return;
    setEditName(selectedBatch.name);
    setEditDescription(selectedBatch.description);
    setIsEditingBatch(true);
  };

  const handleSaveBatch = () => {
    const name = editName.trim();
    if (!name || !selectedBatch) return;
    setBatches((current) => current.map((batch) => (
      batch.id === selectedBatch.id
        ? { ...batch, name, description: editDescription.trim(), updatedAt: new Date().toISOString() }
        : batch
    )));
    updateBatchPath(basePath, name, activeDetailTab, true);
    setIsEditingBatch(false);
  };

  const handleDeleteBatch = async () => {
    if (!selectedBatch) return;
    if (useRemoteStorage) {
      await api.deleteContactBatch(selectedBatch.id).catch(() => undefined);
    }
    setBatches((current) => current.filter((batch) => batch.id !== selectedBatch.id));
    setSelectedBatchId(null);
    updateBatchPath(basePath, undefined, undefined, true);
    setShowDeleteDialog(false);
  };

  const isManualRecord = (record: DataRecord) => record.sku?.toLowerCase().startsWith('manual-') || record.tags?.some((tag) => tag.toLowerCase() === 'manual') || record.notes?.toLowerCase().includes('added manually') || false;

  const handleDeleteManualRecord = () => {
    if (!selectedBatch || !manualRecordToDelete || !isManualRecord(manualRecordToDelete)) return;
    setBatches((current) => current.map((batch) => batch.id === selectedBatch.id
      ? { ...batch, records: batch.records.filter((record) => record.id !== manualRecordToDelete.id), groups: batch.groups?.map((group) => ({ ...group, records: group.records.filter((record) => record.id !== manualRecordToDelete.id) })) }
      : batch));
    setManualRecordToDelete(null);
  };

  const handleToggleColumn = (column: string) => {
    const nextHiddenColumns = hiddenColumns.includes(column)
      ? hiddenColumns.filter((hiddenColumn) => hiddenColumn !== column)
      : [...hiddenColumns, column];
    setHiddenColumns(nextHiddenColumns);
    if (selectedBatch) {
      saveHiddenColumns(selectedBatch.id, nextHiddenColumns, hiddenColumnsStorageKey);
      setBatches((current) => current.map((batch) => (
        batch.id === selectedBatch.id ? { ...batch, hiddenColumns: nextHiddenColumns } : batch
      )));
    }
  };

  const handleOpenGroupGenerator = () => {
    const count = Math.max(1, Math.min(20, generatedGroups.length || Number(groupCount) || 1));
    setGroupCount(String(count));
    setGroupNames(Array.from({ length: count }, (_, index) => generatedGroups[index]?.name || `Group ${index + 1}`));
    setManualGroupRecordIds(Array.from({ length: count }, (_, index) => generatedGroups[index]?.records.map((record) => record.id) || []));
    setManualGroupEmails(Array.from({ length: count }, (_, index) => generatedGroups[index]?.records.map((record) => getUploadedValue(record, ['emailaddress', 'email']) || record.email).filter(Boolean).join('\n') || ''));
    setGroupMode('generated');
    setManualSelectionMode('contacts');
    setShowDuplicateGroupError(false);
    setShowGroupGenerator(true);
  };

  const handleGroupCountChange = (value: string) => {
    const count = Math.max(1, Math.min(20, Number(value) || 1));
    setGroupCount(value);
    setGroupNames((current) => Array.from({ length: count }, (_, index) => current[index] || `Group ${index + 1}`));
    setManualGroupRecordIds((current) => Array.from({ length: count }, (_, index) => current[index] || []));
    setManualGroupEmails((current) => Array.from({ length: count }, (_, index) => current[index] || ''));
    setShowDuplicateGroupError(false);
  };

  const normalizedGroupNames = groupNames.map((name, index) => (name.trim() || `Group ${index + 1}`).replace(/\s+/g, ' ').toLowerCase());
  const duplicateGroupNameIndexes = new Set(normalizedGroupNames.flatMap((name, index) => (
    normalizedGroupNames.indexOf(name) !== normalizedGroupNames.lastIndexOf(name) ? [index] : []
  )));

  const handleGenerateGroups = () => {
    if (!selectedBatch) return;
    if (duplicateGroupNameIndexes.size > 0) {
      setShowDuplicateGroupError(true);
      return;
    }
    const names = groupNames.map((name, index) => name.trim() || `Group ${index + 1}`);
    const groups: ContactGroup[] = names.map((name, index) => ({
      id: `${selectedBatch.id}-group-${index + 1}`,
      name,
      records: groupMode === 'manual'
        ? selectedBatch.records
          .filter((record) => manualGroupRecordIds[index]?.includes(record.id))
          .map((record) => groupMode === 'manual' && manualSelectionMode === 'emails'
            ? getRecordWithEmail(record, getMatchingPastedEmail(record, manualGroupEmails[index] || ''))
            : record)
        : selectedBatch.records.filter((record) => {
          const agencyOrOffice = getGroupOrganizationValue(record);
          return normalizeGroupValue(agencyOrOffice) === normalizeGroupValue(name);
        }),
      recordStatuses: {},
    }));
    setBatches((current) => current.map((batch) => (
      batch.id === selectedBatch.id ? { ...batch, groups } : batch
    )));
    setShowGroupGenerator(false);
    setActiveDetailTab('groups');
    updateBatchPath(basePath, selectedBatch.name, 'groups');
    setGroupsSaved(false);
  };

  const handleManualRecordToggle = (groupIndex: number, recordId: string) => {
    setManualGroupRecordIds((current) => current.map((recordIds, index) => {
      if (index === groupIndex) {
        return recordIds.includes(recordId) ? recordIds.filter((id) => id !== recordId) : [...recordIds, recordId];
      }
      return recordIds.filter((id) => id !== recordId);
    }));
  };

  const handleManualEmailsChange = (groupIndex: number, value: string) => {
    const emails = extractEmails(value);
    setManualGroupEmails((current) => current.map((item, index) => index === groupIndex ? value : item));
    const matchingRecordIds = selectedBatch?.records.filter((record) => [...getRecordEmails(record)].some((email) => emails.has(email))).map((record) => record.id) || [];
    setManualGroupRecordIds((current) => current.map((recordIds, index) => index === groupIndex
      ? recordIds.filter((recordId) => matchingRecordIds.includes(recordId))
      : recordIds.filter((recordId) => !matchingRecordIds.includes(recordId))));
  };

  const handleSaveGeneratedGroups = async () => {
    if (!selectedBatch) return;
    const updatedBatch: ContactBatch = { ...selectedBatch, updatedAt: new Date().toISOString() };
    const batchesToSave = batches.map((batch) => (
      batch.id === selectedBatch.id ? updatedBatch : batch
    ));
    setIsSavingGroups(true);
    try {
      if (useRemoteStorage) {
        await api.saveBatch(updatedBatch);
        lastSavedBatchesRef.current.set(updatedBatch.id, JSON.stringify(updatedBatch));
      }
      setBatches(batchesToSave);
      setGroupsSaved(true);
    } finally {
      setIsSavingGroups(false);
    }
  };

  const handleGroupStatusChange = (groupId: string, recordId: string, status: GroupRecordStatus) => {
    if (!selectedBatch) return;
    setBatches((current) => current.map((batch) => {
      if (batch.id !== selectedBatch.id) return batch;
      return {
        ...batch,
        groups: (batch.groups || []).map((group) => (
          group.id === groupId
            ? { ...group, recordStatuses: { ...(group.recordStatuses || {}), [recordId]: status } }
            : group
        )),
      };
    }));
    setGroupsSaved(false);
  };

  const getUploadedValue = (record: DataRecord, aliases: string[]) => {
    const fields = record.customFields || {};
    const normalizedFields = Object.entries(fields).reduce<Record<string, string>>((result, [key, value]) => {
      result[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = value;
      return result;
    }, {});
    const value = aliases.map((alias) => normalizedFields[alias.replace(/[^a-z0-9]/gi, '').toLowerCase()]).find(Boolean);
    return value?.trim() || '';
  };
  const getGroupOrganizationValue = (record: DataRecord) => {
    const exactValue = getUploadedValue(record, [
      'agency',
      'agencyname',
      'agencynamegroups',
      'agencygovernmentoffice',
      'governmentoffice',
      'governmentagency',
      'office',
      'officedivision',
      'division',
      'group',
      'groups',
    ]);
    if (exactValue) return exactValue;
    return Object.entries(record.customFields || {}).find(([key, value]) => {
      const normalizedKey = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
      return (normalizedKey.includes('agency') || normalizedKey.includes('governmentoffice')) && String(value || '').trim();
    })?.[1]?.trim() || '';
  };

  const normalizeEmail = (value: string) => {
    const normalized = value.replace(/[\u200B-\u200D\uFEFF]/g, '').trim().toLowerCase();
    return normalized.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i)?.[0] || normalized;
  };
  const extractEmails = (value: string) => new Set(
    (value.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/gi) || [])
      .map(normalizeEmail),
  );
  const getRecordEmails = (record: DataRecord) => {
    const emailValues = Object.entries(record.customFields || {})
      .filter(([key]) => key.replace(/[^a-z0-9]/gi, '').toLowerCase().includes('email'))
      .map(([, value]) => value);
    return extractEmails([...emailValues, record.email || ''].join(' '));
  };
  const getRecordEmail = (record: DataRecord) => [...getRecordEmails(record)][0] || '';
  const isMoodleEnrolled = (record: DataRecord) => [...getRecordEmails(record)].some((email) => moodleEnrolledEmails.has(email));
  const isStatusColumn = (column: string) => column.replace(/[^a-z0-9]/gi, '').toLowerCase() === 'status';
  const getContactStatus = (record: DataRecord) => {
    if (isMoodleEnrolled(record)) return 'Enrolled';
    const groupStatus = generatedGroups
      .map((group) => group.recordStatuses?.[record.id])
      .find((status) => status === 'Enrolled' || status === 'For checking' || status === 'No action');
    if (groupStatus === 'Enrolled') return 'Enrolled';
    if (groupStatus === 'For checking') return 'In progress';
    const uploadedStatus = getUploadedValue(record, ['status', 'enrollmentstatus', 'contactstatus']).toLowerCase();
    if (uploadedStatus.includes('enroll')) return 'Enrolled';
    if (uploadedStatus.includes('progress') || uploadedStatus.includes('checking')) return 'In progress';
    return 'Not yet checked';
  };
  const getMatchingPastedEmail = (record: DataRecord, pastedValue: string) => {
    const pastedEmails = extractEmails(pastedValue);
    return [...getRecordEmails(record)].find((email) => pastedEmails.has(email)) || getRecordEmail(record);
  };
  const getRecordWithEmail = (record: DataRecord, email: string): DataRecord => ({
    ...record,
    email,
    customFields: Object.fromEntries(Object.entries(record.customFields || {}).map(([key, value]) => (
      ['email', 'emailaddress'].includes(key.replace(/[^a-z0-9]/gi, '').toLowerCase()) || key.replace(/[^a-z0-9]/gi, '').toLowerCase().includes('emailaddress') ? [key, email] : [key, value]
    ))),
  });
  const getRecordDisplayName = (record: DataRecord) => getUploadedValue(record, ['namegivennamesmiddleinitiallastname', 'name', 'fullname', 'contactname', 'respondent']) || record.name || 'Unnamed contact';

  const handleExportContacts = () => {
    if (!selectedBatch) return;
    const cohort = getBatchCohort(selectedBatch.name);
    const rows = selectedBatch.records.map((record) => {
      const { firstname, lastname } = splitContactName(getRecordDisplayName(record));
      return {
        username: [normalizeUsernamePart(firstname), normalizeUsernamePart(lastname)].filter(Boolean).join('.'),
        firstname,
        lastname,
        email: getContactEmail(record),
        cohort1: cohort,
      };
    });
    const csv = Papa.unparse(rows, { columns: ['username', 'firstname', 'lastname', 'email', 'cohort1'] });
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedBatch.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'contacts'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const groupTableValue = (record: DataRecord, column: string) => {
    if (column === 'Name') return getUploadedValue(record, ['namegivennamesmiddleinitiallastname', 'name', 'fullname', 'contactname', 'respondent']) || record.name;
    if (column === 'Sex') return getUploadedValue(record, ['sex', 'gender']);
    if (column === 'Office') return getUploadedValue(record, ['officedivisionpleasedonotabbreviate', 'officedivision', 'office', 'division']);
    if (column === 'Position') return getUploadedValue(record, ['designationpleasedonotabbreviate', 'designation', 'position']);
    if (column === 'Email') return getRecordEmail(record);
    return getUploadedValue(record, ['mobilenumber', 'mobile', 'vibernumber', 'mobileorvibernumber']);
  };

  const getGroupRowNumber = (groupIndex: number, recordIndex: number) => (
    generatedGroups.slice(0, groupIndex).reduce((total, group) => total + group.records.length, 0) + recordIndex + 1
  );

  useEffect(() => {
    if (!enableMoodleSync) {
      setMoodleEnrolledEmails(new Set());
      setMoodleSyncError('');
      setIsSyncingMoodle(false);
      return;
    }
    if (!selectedBatch) {
      setMoodleEnrolledEmails(new Set());
      setMoodleSyncError('');
      return;
    }

    const emails: string[] = Array.from(new Set<string>(selectedBatch.records.flatMap((record) => Array.from(getRecordEmails(record)))));
    if (emails.length === 0) {
      setMoodleEnrolledEmails(new Set());
      setMoodleSyncError('');
      return;
    }

    let cancelled = false;
    setIsSyncingMoodle(true);
    setMoodleSyncError('');
    api.getMoodleEnrollmentStatus(emails)
      .then(({ enrolledEmails }) => {
        if (!cancelled) setMoodleEnrolledEmails(new Set(enrolledEmails.map(normalizeEmail)));
      })
      .catch((error) => {
        if (!cancelled) {
          setMoodleEnrolledEmails(new Set());
          setMoodleSyncError(error instanceof Error ? error.message : 'Unable to synchronize Moodle enrollments.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsSyncingMoodle(false);
      });
    return () => { cancelled = true; };
  }, [enableMoodleSync, selectedBatchId, selectedBatch?.records, moodleSyncVersion]);

  if (selectedBatch) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <button
              onClick={() => {
                closeBatch();
                setShowImporter(false);
              }}
              className="mb-3 flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Contact Database
            </button>
            {isEditingBatch ? (
              <div className="space-y-2">
                <input
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  className="h-9 w-full rounded-md border border-neutral-200 px-3 text-sm font-semibold text-neutral-900 focus:border-neutral-900 focus:outline-none"
                  placeholder="Batch name"
                  autoFocus
                />
                <input
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  className="h-8 w-full rounded-md border border-neutral-200 px-3 text-xs text-neutral-600 focus:border-neutral-900 focus:outline-none"
                  placeholder="Batch description"
                />
                <div className="flex gap-2">
                  <Button variant="primary" size="sm" onClick={handleSaveBatch} disabled={!editName.trim()}>Save changes</Button>
                  <Button variant="ghost" size="sm" onClick={() => setIsEditingBatch(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
            <div className="flex items-center gap-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg text-white ${selectedBatch.accent}`}>
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900">{selectedBatch.name}</h1>
                <p className="mt-0.5 text-xs text-neutral-500">{selectedBatch.description}</p>
              </div>
            </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<FileText className="h-3.5 w-3.5" />}
              onClick={() => setShowBatchNotes(true)}
              disabled={selectedBatch.records.length === 0}
            >
              Notes
              {(() => {
                const groupedIds = new Set(generatedGroups.flatMap((g) => g.records.map((r) => r.id)));
                const duplicateIds = new Set(
                  getBatchDuplicateEntries(selectedBatch.records)
                    .filter((entry) => !groupedIds.has(entry.record.id))
                    .map((entry) => entry.record.id),
                );
                const flaggedCount = new Set([
                  ...duplicateIds,
                  ...selectedBatch.records.filter((r) => getContactStatus(r) !== 'Enrolled').map((r) => r.id),
                  ...selectedBatch.records.filter((r) => !groupedIds.has(r.id)).map((r) => r.id),
                ]).size;
                return flaggedCount > 0 ? ` (${flaggedCount})` : '';
              })()}
            </Button>
            <Button variant="outline" size="sm" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={handleStartEditing} disabled={isEditingBatch}>Edit batch</Button>
            <Button variant="outline" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setShowDeleteDialog(true)}>Delete batch</Button>
            <Button variant="outline" size="sm" leftIcon={<Wand2 className="h-3.5 w-3.5" />} onClick={handleOpenGroupGenerator} disabled={selectedBatch.records.length === 0}>Generate groups</Button>
            <Button variant="outline" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setShowManualEntry(!showManualEntry)}>
              {showManualEntry ? 'Close Form' : 'Add contact'}
            </Button>
            <Button variant="primary" size="sm" leftIcon={<FileSpreadsheet className="h-3.5 w-3.5" />} onClick={() => setShowImporter(!showImporter)}>
              {showImporter ? 'Close Upload' : 'Upload Excel'}
            </Button>
          </div>
        </div>

        {showImporter && (
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
            <ImportsPage
              onImportRecords={handleImportedRecords}
              onNavigate={() => undefined}
              existingRecords={selectedBatch.records}
            />
          </div>
        )}

        {showManualEntry && (
          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Add contact manually</h2>
                <p className="mt-1 text-xs text-neutral-500">Enter a contact directly. The record can be assigned to generated groups afterward.</p>
              </div>
              <button type="button" onClick={() => setShowManualEntry(false)} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Close manual contact form">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ['name', 'Name', true],
                ['email', 'Email Address', false],
                ['sex', 'Sex', false],
                ['office', 'Office', false],
                ['position', 'Position', false],
                ['mobile', 'Mobile Number', false],
              ] as const).map(([field, label, required]) => (
                <label key={field} className="text-xs font-medium text-neutral-700">
                  {label}{required ? ' *' : ''}
                  <input
                    value={manualContact[field]}
                    onChange={(event) => handleManualContactChange(field, event.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-neutral-200 px-3 text-sm font-normal text-neutral-900 focus:border-neutral-900 focus:outline-none"
                    required={required}
                    type={field === 'email' ? 'email' : 'text'}
                  />
                </label>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowManualEntry(false)}>Cancel</Button>
              <Button variant="primary" size="sm" leftIcon={<Save className="h-3.5 w-3.5" />} onClick={handleAddManualContact} disabled={!manualContact.name.trim()}>Save contact</Button>
            </div>
          </div>
        )}

        {generatedGroups.length > 0 && (
          <div className="flex gap-1 border-b border-neutral-200">
            <button
              type="button"
              onClick={() => {
                setActiveDetailTab('records');
                updateBatchPath(basePath, selectedBatch.name, 'records');
              }}
              className={`border-b-2 px-3 py-2 text-xs font-medium ${activeDetailTab === 'records' ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}
            >
              Records
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDetailTab('groups');
                updateBatchPath(basePath, selectedBatch.name, 'groups');
              }}
              className={`border-b-2 px-3 py-2 text-xs font-medium ${activeDetailTab === 'groups' ? 'border-neutral-900 text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}
            >
              Generated groups ({generatedGroups.length})
            </button>
          </div>
        )}

        {showGroupGenerator && (
          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-xs">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Generate groups</h2>
                <p className="mt-1 text-xs text-neutral-500">Choose how many groups to create, then name each agency or group.</p>
              </div>
              <button type="button" onClick={() => setShowGroupGenerator(false)} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Close group generator">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 max-w-xs">
              <label htmlFor="group-count" className="block text-xs font-medium text-neutral-700">Number of groups</label>
              <input
                id="group-count"
                type="number"
                min="1"
                max="20"
                value={groupCount}
                onChange={(event) => handleGroupCountChange(event.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-neutral-200 px-3 text-sm text-neutral-900 focus:border-neutral-900 focus:outline-none"
              />
            </div>
            <div className="mt-4 flex w-fit rounded-md border border-neutral-200 p-1" role="group" aria-label="Group creation mode">
              <button type="button" onClick={() => setGroupMode('generated')} className={`rounded px-3 py-1.5 text-xs font-medium ${groupMode === 'generated' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-50'}`}>Use uploaded group values</button>
              <button type="button" onClick={() => setGroupMode('manual')} className={`rounded px-3 py-1.5 text-xs font-medium ${groupMode === 'manual' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-50'}`}>Create manually</button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {groupNames.map((name, index) => (
                <div key={index} className="text-xs font-medium text-neutral-700">
                  {groupMode === 'manual' ? 'Group name' : `Group ${index + 1} / Agency name`}
                  <input
                    value={name}
                    onChange={(event) => {
                      setGroupNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item));
                      setShowDuplicateGroupError(false);
                    }}
                    className={`mt-1 h-9 w-full rounded-md border px-3 text-sm font-normal text-neutral-900 focus:outline-none ${showDuplicateGroupError && duplicateGroupNameIndexes.has(index) ? 'border-red-400 focus:border-red-500' : 'border-neutral-200 focus:border-neutral-900'}`}
                    placeholder={groupMode === 'manual' ? `Manual group ${index + 1}` : `Group ${index + 1}`}
                    aria-invalid={showDuplicateGroupError && duplicateGroupNameIndexes.has(index)}
                  />
                  {groupMode === 'manual' && (
                    <div className="mt-2">
                      <div className="mb-2 flex w-fit rounded-md border border-neutral-200 p-1" role="group" aria-label={`Contact selection method for group ${index + 1}`}>
                        <button type="button" onClick={() => setManualSelectionMode('contacts')} className={`rounded px-2 py-1 text-[11px] font-medium ${manualSelectionMode === 'contacts' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-50'}`}>Choose contacts</button>
                        <button type="button" onClick={() => setManualSelectionMode('emails')} className={`rounded px-2 py-1 text-[11px] font-medium ${manualSelectionMode === 'emails' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-50'}`}>Paste emails</button>
                      </div>
                      {manualSelectionMode === 'emails' && (
                        <textarea
                          value={manualGroupEmails[index] || ''}
                          onChange={(event) => handleManualEmailsChange(index, event.target.value)}
                          className="mb-2 min-h-20 w-full resize-y rounded-md border border-neutral-200 px-2.5 py-2 text-xs font-normal text-neutral-900 focus:border-neutral-900 focus:outline-none"
                          placeholder="Paste emails separated by commas, spaces, or new lines"
                        />
                      )}
                      <div className="max-h-48 overflow-y-auto rounded-md border border-neutral-200 bg-neutral-50 p-2">
                      {selectedBatch.records.filter((record) => manualSelectionMode === 'contacts' || getRecordEmails(record).size > 0 && [...getRecordEmails(record)].some((email) => extractEmails(manualGroupEmails[index] || '').has(email))).map((record) => (
                        <label key={record.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 font-normal text-neutral-700 hover:bg-white">
                          <input
                            type="checkbox"
                            checked={manualGroupRecordIds[index]?.includes(record.id) || false}
                            onChange={() => handleManualRecordToggle(index, record.id)}
                            className="mt-0.5 accent-neutral-900"
                          />
                          <span className="min-w-0 truncate">{getRecordDisplayName(record)}<span className="ml-1 text-neutral-400">({manualSelectionMode === 'emails' ? getMatchingPastedEmail(record, manualGroupEmails[index] || '') : getRecordEmail(record) || 'no email'})</span></span>
                        </label>
                      ))}
                      {manualSelectionMode === 'emails' && manualGroupEmails[index]?.trim() && selectedBatch.records.every((record) => ![...getRecordEmails(record)].some((email) => extractEmails(manualGroupEmails[index]).has(email))) && <p className="px-2 py-2 text-[11px] font-normal text-neutral-500">No matching contacts found.</p>}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {showDuplicateGroupError && duplicateGroupNameIndexes.size > 0 && (
              <p className="mt-3 text-xs font-medium text-red-600">Group names must be unique. Rename the highlighted groups before continuing.</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowGroupGenerator(false)}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={handleGenerateGroups}>{groupMode === 'manual' ? 'Create groups' : 'Generate groups'}</Button>
            </div>
          </div>
        )}

        {activeDetailTab === 'groups' && generatedGroups.length > 0 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">Generated groups</h2>
              <p className="mt-1 text-xs text-neutral-500">Each group collects contacts whose Agency/Government Office matches the group name.</p>
            </div>
            <div className="flex justify-end">
              <div className="flex items-center gap-2">
                {groupsSaved && <span className="flex items-center gap-1 text-xs text-emerald-700"><Check className="h-3.5 w-3.5" /> Saved</span>}
                {enableMoodleSync && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isSyncingMoodle ? 'animate-spin' : ''}`} />}
                    onClick={() => setMoodleSyncVersion((version) => version + 1)}
                    disabled={isSyncingMoodle}
                    title={moodleSyncError || 'Refresh enrollment status from Moodle'}
                  >
                    {isSyncingMoodle ? 'Syncing' : 'Sync Moodle'}
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Save className="h-3.5 w-3.5" />}
                  onClick={handleSaveGeneratedGroups}
                  isLoading={isSavingGroups}
                >
                  Save generated groups
                </Button>
              </div>
            </div>
            {generatedGroups.map((group, groupIndex) => (
              <section key={group.id} className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs">
                <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-neutral-900">{group.name}</h3>
                    <p className="mt-0.5 text-xs text-neutral-500">{group.records.length} contacts</p>
                  </div>
                  <Badge variant="neutral" size="sm">Agency</Badge>
                </div>
                {group.records.length === 0 ? (
                  <div className="px-5 py-10 text-center text-xs text-neutral-500">No contacts assigned to this group.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-left text-xs">
                      <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                        <tr>
                          <th className="px-5 py-3 font-semibold">No.</th>
                          <th className="px-5 py-3 font-semibold">Name</th>
                          <th className="px-5 py-3 font-semibold">Sex</th>
                          <th className="px-5 py-3 font-semibold">Office</th>
                          <th className="px-5 py-3 font-semibold">Position</th>
                          <th className="px-5 py-3 font-semibold">Email</th>
                          <th className="px-5 py-3 font-semibold">Mobile Number</th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {group.records.map((record, index) => (
                          <tr key={record.id} className="hover:bg-neutral-50">
                            <td className="px-5 py-3.5 text-neutral-600">{getGroupRowNumber(groupIndex, index)}</td>
                            <td className="px-5 py-3.5 text-neutral-900">{groupTableValue(record, 'Name') || '-'}</td>
                            <td className="px-5 py-3.5 text-neutral-600">{groupTableValue(record, 'Sex') || '-'}</td>
                            <td className="px-5 py-3.5 text-neutral-600">{groupTableValue(record, 'Office') || '-'}</td>
                            <td className="px-5 py-3.5 text-neutral-600">{groupTableValue(record, 'Position') || '-'}</td>
                            <td className="px-5 py-3.5 text-neutral-600">{groupTableValue(record, 'Email') || '-'}</td>
                            <td className="px-5 py-3.5 text-neutral-600">{groupTableValue(record, 'Mobile Number') || '-'}</td>
                            <td className="px-5 py-3.5">
                              <select
                                value={isMoodleEnrolled(record) ? 'Enrolled' : group.recordStatuses?.[record.id] || 'No action'}
                                onChange={(event) => handleGroupStatusChange(group.id, record.id, event.target.value as GroupRecordStatus)}
                                disabled={isMoodleEnrolled(record)}
                                title={isMoodleEnrolled(record) ? 'Enrollment synchronized from Moodle' : undefined}
                                className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-700 focus:border-neutral-900 focus:outline-none"
                              >
                                <option value="No action">No action</option>
                                <option value="For checking">For checking</option>
                                <option value="Enrolled">Enrolled</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        {activeDetailTab === 'records' && (
          <div className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Contact records</h2>
                <p className="mt-0.5 text-xs text-neutral-500">{selectedBatch.records.length} contacts in this batch</p>
              </div>
              <div className="relative">
                  {basePath === '/prism/contact-database' && <Button variant="outline" size="sm" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={handleExportContacts} disabled={selectedBatch.records.length === 0}>Export CSV</Button>}
                  <span className="inline-block w-2" aria-hidden="true" />
                  <Button variant="outline" size="sm" leftIcon={<Columns3 className="h-3.5 w-3.5" />} onClick={() => setShowColumnMenu(!showColumnMenu)}>
                    Columns
                  </Button>
                  {showColumnMenu && (
                    <div className="absolute right-0 top-10 z-20 w-56 rounded-lg border border-neutral-200 bg-white p-2 shadow-lg">
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Show columns</p>
                    {tableColumns.map((column) => (
                      <label key={column} className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-xs text-neutral-700 hover:bg-neutral-50">
                        <input
                          type="checkbox"
                          checked={!hiddenColumns.includes(column)}
                          onChange={() => handleToggleColumn(column)}
                          className="h-3.5 w-3.5 accent-neutral-900"
                        />
                        <span className="truncate">{column}</span>
                      </label>
                    ))}
                  </div>
                  )}
              </div>
            </div>
            {selectedBatch.records.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <Database className="mx-auto h-7 w-7 text-neutral-300" />
                <p className="mt-3 text-sm font-semibold text-neutral-900">This batch is empty</p>
                <p className="mt-1 text-xs text-neutral-500">Upload an Excel or CSV file to populate its table.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className={`w-full text-left text-xs ${hasUploadedColumns ? 'min-w-[720px]' : 'min-w-[920px]'}`}>
                  <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                    <tr>
                      {hasUploadedColumns ? visibleColumns.map((column) => (
                        <th key={column} className="px-5 py-3 font-semibold">{column}</th>
                      )) : (
                        <>
                          {visibleColumns.includes('Contact') && <th className="px-5 py-3 font-semibold">Contact</th>}
                          {visibleColumns.includes('Organization') && <th className="px-5 py-3 font-semibold">Organization</th>}
                          {visibleColumns.includes('Email') && <th className="px-5 py-3 font-semibold">Email</th>}
                          {visibleColumns.includes('Category') && <th className="px-5 py-3 font-semibold">Category</th>}
                          {visibleColumns.includes('Status') && <th className="px-5 py-3 font-semibold">Status</th>}
                        </>
                      )}
                      <th className="w-12 px-3 py-3" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {paginatedRecords.map((record) => (
                      <tr key={record.id} className="group hover:bg-neutral-50">
                          {hasUploadedColumns ? visibleColumns.map((column) => (
                          <td key={column} className="px-5 py-3.5 text-neutral-600">{isStatusColumn(column) ? <Badge variant={getContactStatus(record) === 'Enrolled' ? 'success' : 'neutral'} size="sm">{getContactStatus(record)}</Badge> : column.replace(/[^a-z0-9]/gi, '').toLowerCase().includes('name') && isManualRecord(record) ? <span className="inline-flex flex-wrap items-center gap-2">{record.customFields?.[column] || record.name || '-'}<Badge variant="warning" size="sm">Added manually</Badge></span> : column.replace(/[^a-z0-9]/gi, '').toLowerCase().includes('email') ? getSingleEmail(record.customFields?.[column] || '') : record.customFields?.[column] || '-'}</td>
                        )) : (
                          <>
                            {visibleColumns.includes('Contact') && <td className="px-5 py-3.5 font-medium text-neutral-900"><span className="inline-flex flex-wrap items-center gap-2">{record.name}{isManualRecord(record) && <Badge variant="warning" size="sm">Added manually</Badge>}</span></td>}
                            {visibleColumns.includes('Organization') && <td className="px-5 py-3.5 text-neutral-600">{record.customer}</td>}
                            {visibleColumns.includes('Email') && <td className="px-5 py-3.5 text-neutral-600">{getContactEmail(record) || '-'}</td>}
                            {visibleColumns.includes('Category') && <td className="px-5 py-3.5 text-neutral-600">{record.category}</td>}
                            {visibleColumns.includes('Status') && <td className="px-5 py-3.5"><Badge variant={getContactStatus(record) === 'Enrolled' ? 'success' : 'neutral'} size="sm">{getContactStatus(record)}</Badge></td>}
                          </>
                        )}
                        <td className="w-20 px-3 py-3.5 text-right">{isManualRecord(record) && <button type="button" onClick={() => setManualRecordToDelete(record)} aria-label={`Delete ${getRecordDisplayName(record)}`} title="Delete manually added contact" className="invisible inline-flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-50 hover:text-rose-700 group-hover:visible"><Trash2 className="h-3.5 w-3.5" /> Delete</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {selectedBatch.records.length > 0 && (
              <div className="flex flex-col gap-3 border-t border-neutral-100 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <label htmlFor="contact-page-size">Rows per page</label>
                  <select
                    id="contact-page-size"
                    value={pageSize}
                    onChange={(event) => setPageSize(Number(event.target.value))}
                    className="h-8 rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-700 focus:border-neutral-900 focus:outline-none"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                  <span>Showing {Math.min((currentPage - 1) * pageSize + 1, selectedBatch.records.length)}-{Math.min(currentPage * pageSize, selectedBatch.records.length)} of {selectedBatch.records.length}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Previous page"
                    title="Previous page"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-20 text-center text-xs text-neutral-500">Page {currentPage} of {pageCount}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Next page"
                    title="Next page"
                    onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
                    disabled={currentPage === pageCount}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        <ConfirmDialog
          isOpen={showDeleteDialog}
          onClose={() => setShowDeleteDialog(false)}
          onConfirm={handleDeleteBatch}
          title="Delete this batch?"
          description="This removes the batch from the Contact Database."
          confirmLabel="Delete batch"
        />
        <ConfirmDialog
          isOpen={Boolean(manualRecordToDelete)}
          onClose={() => setManualRecordToDelete(null)}
          onConfirm={handleDeleteManualRecord}
          title="Delete manually added contact?"
          description={`This will remove ${manualRecordToDelete ? getRecordDisplayName(manualRecordToDelete) : 'this contact'} from the batch.`}
          confirmLabel="Delete contact"
        />
        <ContactBatchNotesModal
          isOpen={showBatchNotes}
          onClose={() => setShowBatchNotes(false)}
          batchName={selectedBatch.name}
          records={selectedBatch.records}
          groups={generatedGroups}
          getDisplayName={getRecordDisplayName}
          getEmail={getRecordEmail}
          getAgency={getGroupOrganizationValue}
          getStatus={getContactStatus}
          isSyncingMoodle={isSyncingMoodle}
        />
      </div>
    );
  }

  const yearMap = new Map<number, ContactBatch[]>();
  batches.forEach((batch) => {
    const y = getBatchYear(batch);
    yearMap.set(y, [...(yearMap.get(y) || []), batch]);
  });
  const yearSummaries: YearFolderSummary[] = Array.from(yearMap.entries()).map(([year, items]) => {
    const yearContacts = items.reduce((sum, item) => sum + item.records.length, 0);
    const latestUpdatedAt = items.reduce<string | undefined>((latest, item) => (
      !latest || item.updatedAt > latest ? item.updatedAt : latest
    ), undefined);
    return {
      year,
      count: items.length,
      detailText: `${yearContacts.toLocaleString()} contacts`,
      latestUpdatedAt,
    };
  });
  const visibleBatches = selectedYear !== null
    ? batches.filter((batch) => getBatchYear(batch) === selectedYear)
    : [];

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            {workspaceLabel}
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">
            Contact Database
          </h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">
            Organize relationships into focused contact batches sorted by year. Open a year folder to manage its batches.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[#85827A] tabular-nums">{batches.length} batches · {totalContacts.toLocaleString()} contacts</span>
          <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={handleAddBatch}>
            {selectedYear !== null ? `Add batch (${selectedYear})` : 'Add new batch'}
          </Button>
        </div>
      </header>

      <YearFolderView
        storageKey={`${storageKey}_year_folders`}
        sectionTitle="Contact batch folders by year"
        sectionDescription="Select a year folder to inspect its contact batches and upload tools."
        itemLabelSingular="batch"
        itemLabelPlural="batches"
        summaries={yearSummaries}
        selectedYear={selectedYear}
        onSelectYear={setSelectedYear}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleBatches.map((batch) => (
            <button
              key={batch.id}
              onClick={() => openBatch(batch)}
              className="paper-sheet group flex min-h-[200px] flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer"
            >
              <div className="flex items-start justify-between">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors" aria-hidden="true"><Database className="h-4 w-4" /></div>
                <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
              </div>
              <h3 className="mt-6 text-sm font-semibold text-[#161614]">{batch.name}</h3>
              <p className="mt-1 text-xs leading-5 text-[#57554F]">{batch.description}</p>
              <div className="mt-auto flex items-center justify-between border-t border-[#F0EFEA] pt-3.5 text-[11px] text-[#85827A] tabular-nums">
                <span>{batch.records.length} contacts · {getBatchYear(batch)}</span>
                <span>Updated {formatDateTime(batch.updatedAt)}</span>
              </div>
            </button>
          ))}
        </div>
        {visibleBatches.length === 0 && (
          <div className="rounded-lg border border-dashed border-[#D2CFC8] bg-white px-5 py-14 text-center text-xs text-[#57554F]">
            No contact batches in {selectedYear} yet. Click “Add batch ({selectedYear})” to create one.
          </div>
        )}
      </YearFolderView>
    </div>
  );
};
