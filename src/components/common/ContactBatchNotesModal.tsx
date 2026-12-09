import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, CopyCheck, FileText, Search, UserX, Users } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Badge } from './Badge';
import { ContactGroup, DataRecord } from '../../types';

export interface ContactBatchNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  batchName: string;
  records: DataRecord[];
  groups: ContactGroup[];
  getDisplayName: (record: DataRecord) => string;
  getEmail: (record: DataRecord) => string;
  getAgency: (record: DataRecord) => string;
  getStatus: (record: DataRecord) => string;
  isSyncingMoodle?: boolean;
}

type NotesTab = 'duplicates' | 'not-enrolled' | 'no-group';

const normalizeIdentityValue = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const normalizePhone = (value: string) => value.replace(/\D/g, '');

const getIdentityValues = (record: DataRecord) => {
  const fields = Object.entries(record.customFields || {}).reduce<Record<string, string>>((acc, [key, value]) => {
    acc[key.replace(/[^a-z0-9]/gi, '').toLowerCase()] = String(value || '').trim();
    return acc;
  }, {});

  const valueFor = (aliases: string[]) => aliases.map((alias) => fields[alias]).find(Boolean) || '';
  const valueMatching = (matcher: (fieldName: string) => boolean) =>
    Object.entries(fields).find(([fieldName, value]) => matcher(fieldName) && value)?.[1] || '';

  const name =
    valueFor(['namegivennamesmiddleinitiallastname', 'name', 'fullname', 'contactname', 'respondent']) ||
    valueMatching((fieldName) => fieldName.includes('name') && !fieldName.includes('agency') && !fieldName.includes('office')) ||
    record.name ||
    '';
  const email =
    valueFor(['emailaddress', 'email', 'contactemail']) ||
    valueMatching((fieldName) => fieldName.includes('email')) ||
    record.email ||
    '';
  const phone =
    valueFor(['mobile', 'mobilenumber', 'phonenumber', 'telephone', 'contactnumber', 'mobileorvibernumber']) ||
    valueMatching((fieldName) => /mobile|phone|telephone|viber|contactnumber/.test(fieldName));
  const identifier =
    valueFor(['id', 'employeeid', 'employeenumber', 'personid', 'staffid', 'registrationnumber']) ||
    valueMatching((fieldName) => /employee|personid|staff|registration|(^|number)id/.test(fieldName));

  return {
    name: normalizeIdentityValue(name),
    email: normalizeIdentityValue(email).match(/[\w.!#$%&'*+/=?^_`{|}~-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] || '',
    phone: normalizePhone(phone),
    identifier: normalizeIdentityValue(identifier),
  };
};

export const getBatchDuplicateEntries = (records: DataRecord[]) => {
  const identities = records.map((record) => ({ record, idValues: getIdentityValues(record) }));
  const entries: Array<{ record: DataRecord; reasons: string[] }> = [];

  for (let i = 0; i < identities.length; i += 1) {
    const current = identities[i];
    const reasons = new Set<string>();
    for (let j = 0; j < identities.length; j += 1) {
      if (i === j) continue;
      const other = identities[j];
      if (current.idValues.email && current.idValues.email === other.idValues.email) reasons.add('same email');
      if (current.idValues.name && current.idValues.name === other.idValues.name) reasons.add('same name');
      if (current.idValues.phone && current.idValues.phone.length >= 7 && current.idValues.phone === other.idValues.phone) reasons.add('same phone');
      if (current.idValues.identifier && current.idValues.identifier === other.idValues.identifier) reasons.add('same ID');
    }
    if (reasons.size > 0) {
      entries.push({ record: current.record, reasons: Array.from(reasons) });
    }
  }

  return entries;
};

export const ContactBatchNotesModal: React.FC<ContactBatchNotesModalProps> = ({
  isOpen,
  onClose,
  batchName,
  records,
  groups,
  getDisplayName,
  getEmail,
  getAgency,
  getStatus,
  isSyncingMoodle = false,
}) => {
  const [activeTab, setActiveTab] = useState<NotesTab>('duplicates');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const recordGroupMap = useMemo(() => {
    const map = new Map<string, string>();
    groups.forEach((group) => {
      group.records.forEach((record) => {
        if (!map.has(record.id)) map.set(record.id, group.name);
      });
    });
    return map;
  }, [groups]);

  const duplicateEntries = useMemo(
    () => getBatchDuplicateEntries(records).filter(({ record }) => !recordGroupMap.has(record.id)),
    [records, recordGroupMap],
  );

  const notEnrolledRecords = useMemo(
    () => records.filter((record) => getStatus(record) !== 'Enrolled'),
    [records, getStatus],
  );

  const noGroupRecords = useMemo(
    () => records.filter((record) => !recordGroupMap.has(record.id)),
    [records, recordGroupMap],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesQuery = (record: DataRecord) => {
    if (!normalizedQuery) return true;
    const haystack = [
      getDisplayName(record),
      getEmail(record),
      getAgency(record),
      recordGroupMap.get(record.id) || '',
    ].join(' ').toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  const filteredDuplicates = useMemo(
    () => duplicateEntries.filter(({ record }) => matchesQuery(record)),
    [duplicateEntries, normalizedQuery],
  );
  const filteredNotEnrolled = useMemo(
    () => notEnrolledRecords.filter(matchesQuery),
    [notEnrolledRecords, normalizedQuery],
  );
  const filteredNoGroup = useMemo(
    () => noGroupRecords.filter(matchesQuery),
    [noGroupRecords, normalizedQuery],
  );

  const tabs: Array<{
    id: NotesTab;
    label: string;
    subtitle: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'duplicates',
      label: 'Duplicates',
      subtitle: 'Matching email, name, phone, or ID',
      count: duplicateEntries.length,
      icon: <CopyCheck className="h-4 w-4" />,
    },
    {
      id: 'not-enrolled',
      label: 'Not Enrolled',
      subtitle: isSyncingMoodle ? 'Checking Moodle status...' : 'Pending or not yet enrolled',
      count: notEnrolledRecords.length,
      icon: <UserX className="h-4 w-4" />,
    },
    {
      id: 'no-group',
      label: 'No Group',
      subtitle: 'Not assigned to a generated group',
      count: noGroupRecords.length,
      icon: <Users className="h-4 w-4" />,
    },
  ];

  const handleCopyActiveList = async () => {
    let header = '';
    let lines: string[] = [];

    if (activeTab === 'duplicates') {
      header = `${batchName} — Duplicates (${filteredDuplicates.length})`;
      lines = filteredDuplicates.map(({ record, reasons }) => {
        const email = getEmail(record) || 'No email';
        return `- ${getDisplayName(record)} (${email}) — ${reasons.join(', ')}`;
      });
    } else if (activeTab === 'not-enrolled') {
      header = `${batchName} — Not Enrolled (${filteredNotEnrolled.length})`;
      lines = filteredNotEnrolled.map((record) => {
        const email = getEmail(record) || 'No email';
        const group = recordGroupMap.get(record.id);
        return `- ${getDisplayName(record)} (${email})${group ? ` · ${group}` : ''} — ${getStatus(record)}`;
      });
    } else {
      header = `${batchName} — No Group (${filteredNoGroup.length})`;
      lines = filteredNoGroup.map((record) => {
        const email = getEmail(record) || 'No email';
        const agency = getAgency(record);
        return `- ${getDisplayName(record)} (${email})${agency ? ` · ${agency}` : ''}`;
      });
    }

    const text = [header, ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable.
    }
  };

  const activeCount =
    activeTab === 'duplicates'
      ? filteredDuplicates.length
      : activeTab === 'not-enrolled'
        ? filteredNotEnrolled.length
        : filteredNoGroup.length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#0F6E66]" />
          <span className="text-base font-semibold tracking-[-0.01em] text-[#161614]">Batch Notes</span>
        </div>
      }
      description={`${batchName} · Review duplicates, unenrolled contacts, and participants without a group.`}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* 3 Clean Summary Tabs */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearchQuery('');
                }}
                className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#161614] bg-[#FAF9F6] shadow-[0_1px_2px_rgba(22,22,20,0.04)]'
                    : 'border-[#E6E4DF] bg-white hover:border-[#CFCBC3] hover:bg-[#FAF9F6]/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={isActive ? 'text-[#161614]' : 'text-[#85827A]'}>{tab.icon}</span>
                  <span
                    className={`text-lg font-semibold tabular-nums ${
                      tab.count > 0
                        ? isActive
                          ? 'text-[#161614]'
                          : 'text-[#57554F]'
                        : 'text-[#0F6E66]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-[#161614]">{tab.label}</p>
                <p className="mt-0.5 text-[11px] text-[#85827A] leading-snug">{tab.subtitle}</p>
              </button>
            );
          })}
        </div>

        {/* Search Filter */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#85827A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter by name, email, agency, or group..."
            className="h-9 w-full rounded-md border border-[#E6E4DF] bg-white pl-9 pr-3 text-xs text-[#161614] placeholder:text-[#9A978F] focus:border-[#161614] focus:outline-none"
          />
        </div>

        {/* Spacious Scannable List */}
        <div className="max-h-[46vh] overflow-y-auto rounded-lg border border-[#E6E4DF] bg-white">
          {activeTab === 'duplicates' && (
            filteredDuplicates.length === 0 ? (
              <EmptyTabState message="No duplicate contacts detected in this batch." />
            ) : (
              <ul className="divide-y divide-[#F0EFEA]">
                {filteredDuplicates.map(({ record, reasons }) => {
                  const email = getEmail(record);
                  const agency = getAgency(record);
                  return (
                    <li key={record.id} className="flex flex-col gap-2 px-4 py-3.5 hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#161614]">{getDisplayName(record)}</p>
                        <p className="mt-0.5 truncate text-[11px] text-[#57554F]">
                          {email || 'No email'}
                          {agency ? ` · ${agency}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {reasons.map((reason) => (
                          <Badge key={reason} variant="warning" size="sm">
                            {reason}
                          </Badge>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}

          {activeTab === 'not-enrolled' && (
            filteredNotEnrolled.length === 0 ? (
              <EmptyTabState message="All contacts in this batch are enrolled." />
            ) : (
              <ul className="divide-y divide-[#F0EFEA]">
                {filteredNotEnrolled.map((record) => {
                  const email = getEmail(record);
                  const agency = getAgency(record);
                  const groupName = recordGroupMap.get(record.id);
                  const status = getStatus(record);
                  return (
                    <li key={record.id} className="flex flex-col gap-2 px-4 py-3.5 hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#161614]">{getDisplayName(record)}</p>
                        <p className="mt-0.5 truncate text-[11px] text-[#57554F]">
                          {email || 'No email'}
                          {agency ? ` · ${agency}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {groupName && (
                          <Badge variant="outline" size="sm">
                            {groupName}
                          </Badge>
                        )}
                        <Badge variant={status === 'In progress' ? 'warning' : 'neutral'} size="sm">
                          {status}
                        </Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}

          {activeTab === 'no-group' && (
            filteredNoGroup.length === 0 ? (
              <EmptyTabState message="Every contact in this batch has been assigned to a group." />
            ) : (
              <ul className="divide-y divide-[#F0EFEA]">
                {filteredNoGroup.map((record) => {
                  const email = getEmail(record);
                  const agency = getAgency(record);
                  return (
                    <li key={record.id} className="flex flex-col gap-2 px-4 py-3.5 hover:bg-[#FAF9F6] sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#161614]">{getDisplayName(record)}</p>
                        <p className="mt-0.5 truncate text-[11px] text-[#57554F]">
                          {email || 'No email'}
                          {agency ? ` · ${agency}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <Badge variant="neutral" size="sm">Unassigned</Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E4DF] pt-3">
          <p className="text-[11px] text-[#85827A] tabular-nums">
            Showing {activeCount} {activeCount === 1 ? 'contact' : 'contacts'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={copied ? <Check className="h-3.5 w-3.5 text-[#0F6E66]" /> : <Copy className="h-3.5 w-3.5" />}
              onClick={() => void handleCopyActiveList()}
              disabled={activeCount === 0}
            >
              {copied ? 'Copied' : 'Copy list'}
            </Button>
            <Button variant="primary" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

const EmptyTabState: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <CheckCircle2 className="h-5 w-5 text-[#0F6E66]" />
    <p className="text-xs font-medium text-[#57554F]">{message}</p>
  </div>
);
