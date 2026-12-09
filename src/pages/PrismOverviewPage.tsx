import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Database,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { api } from '../services/api';
import { ContactBatch, DataRecord } from '../types';

interface ScoreBatch {
  id: string;
  name: string;
  sourceContactBatchId: string;
  scores?: Record<string, Record<string, string>>;
  deadlines?: Record<string, { deadline: string; extensionDeadline?: string }>;
  updatedAt: string;
}

interface PrismOverviewPageProps {
  onNavigate: (page: string) => void;
}

interface AttentionDetail {
  primary: string;
  secondary: string;
}

interface AttentionItem {
  id: string;
  count: number;
  label: string;
  title: string;
  description: string;
  details: AttentionDetail[];
}

const deadlineLabels: Record<string, string> = {
  'eb-1-4': 'EB quizzes 1-4',
  'intro-1-3': 'Intro Course quizzes 1-3',
  'intro-4-7': 'Intro Course quizzes 4-7',
};
const REQUIRED_SCORE_KEYS = [
  'EB:Pre Test',
  'EB:Mod 1',
  'EB:Mod 2',
  'EB:Post Test',
  'Intro Course:Pre Test',
  'Intro Course:Mod 2',
  'Intro Course:Mod 3',
  'Intro Course:Mod 4',
  'Intro Course:Mod 5',
  'Intro Course:Mod 6',
  'Intro Course:Post Test',
];

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

const getEmail = (record: DataRecord) => {
  const customEmail = Object.entries(record.customFields || {}).find(([key, value]) => (
    normalize(key).includes('email') && String(value || '').includes('@')
  ))?.[1];
  return String(customEmail || record.email || '').trim();
};

const getRecordName = (record: DataRecord) => {
  const customName = Object.entries(record.customFields || {}).find(([key, value]) => (
    normalize(key).includes('name') && String(value || '').trim()
  ))?.[1];
  return String(customName || record.name || 'Unnamed participant').trim();
};

const formatShortDate = (value: string) => {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
};

const formatUpdatedAt = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date);
};

export const PrismOverviewPage: React.FC<PrismOverviewPageProps> = ({ onNavigate }) => {
  const [contactBatches, setContactBatches] = useState<ContactBatch[]>([]);
  const [scoreBatches, setScoreBatches] = useState<ScoreBatch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [moodleOnlineUsers, setMoodleOnlineUsers] = useState<number | null>(null);
  const [moodleLast7DaysUsers, setMoodleLast7DaysUsers] = useState<number | null>(null);
  const [selectedAttention, setSelectedAttention] = useState<AttentionItem | null>(null);
  const [selectedIncompleteBatchId, setSelectedIncompleteBatchId] = useState<string | null>(null);
  const [ongoingBatchIndex, setOngoingBatchIndex] = useState(0);

  const loadOverview = async () => {
    setIsLoading(true);
    const [contactsResult, scoresResult, moodleOnlineUsersResult] = await Promise.allSettled([
      api.getBatches(),
      api.getScoreBatches(),
      api.getMoodleOnlineUsers(),
    ]);
    setContactBatches(contactsResult.status === 'fulfilled' ? contactsResult.value : []);
    setScoreBatches(scoresResult.status === 'fulfilled' ? scoresResult.value as ScoreBatch[] : []);
    setMoodleOnlineUsers(moodleOnlineUsersResult.status === 'fulfilled' ? moodleOnlineUsersResult.value.count : null);
    setMoodleLast7DaysUsers(moodleOnlineUsersResult.status === 'fulfilled' ? moodleOnlineUsersResult.value.last7DaysCount : null);
    setIsLoading(false);
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  useEffect(() => {
    setOngoingBatchIndex(0);
  }, [contactBatches.length]);

  const uniqueRecords = Array.from(new Map<string, DataRecord>(
    contactBatches.flatMap((batch) => batch.records).map((record) => [record.id, record]),
  ).values());
  const groupedRecordIds = new Set(contactBatches.flatMap((batch) => (
    (batch.groups || []).flatMap((group) => group.records.map((record) => record.id))
  )));
  const missingEmailRecords = uniqueRecords.filter((record) => !getEmail(record).includes('@'));
  const ungroupedRecords = uniqueRecords.filter((record) => !groupedRecordIds.has(record.id));
  const missingEmailCount = missingEmailRecords.length;
  const ungroupedCount = ungroupedRecords.length;
  const batchesWithoutScores = contactBatches.filter((batch) => (
    !scoreBatches.some((scoreBatch) => scoreBatch.sourceContactBatchId === batch.id)
  ));
  const latestBatch = [...contactBatches].sort((first, second) => (
    new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime()
  ))[0];
  const latestBatchGroupCount = latestBatch?.groups?.length || 0;
  const latestBatchGroupedCount = new Set((latestBatch?.groups || []).flatMap((group) => group.records.map((record) => record.id))).size;
  const latestBatchProgress = latestBatch?.records.length
    ? Math.round((latestBatchGroupedCount / latestBatch.records.length) * 100)
    : 0;

  const deadlines = scoreBatches.flatMap((batch) => Object.entries(
    (batch.deadlines || {}) as Record<string, { deadline: string; extensionDeadline?: string }>,
  ).flatMap(([key, definition]) => {
    const effectiveDate = definition.extensionDeadline || definition.deadline;
    return effectiveDate ? [{
      id: `${batch.id}-${key}`,
      label: deadlineLabels[key] || key,
      batchName: batch.name,
      date: effectiveDate,
      hasExtension: Boolean(definition.extensionDeadline),
    }] : [];
  })).sort((first, second) => first.date.localeCompare(second.date));
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const upcomingDeadlines = deadlines.filter((deadline) => new Date(`${deadline.date}T00:00:00`) >= now).slice(0, 3);
  const overdueDeadlineItems = deadlines.filter((deadline) => new Date(`${deadline.date}T00:00:00`) < now);
  const overdueDeadlines = overdueDeadlineItems.length;

  const findRecordBatchName = (recordId: string) => contactBatches.find((batch) => (
    batch.records.some((record) => record.id === recordId)
  ))?.name || 'Unknown batch';
  const attentionItems: AttentionItem[] = [
    missingEmailCount > 0 ? {
      id: 'missing-email',
      count: missingEmailCount,
      label: 'participants are missing a valid email',
      title: 'Participants missing a valid email',
      description: 'These participants cannot be reliably matched or synchronized with Moodle.',
      details: missingEmailRecords.map((record) => ({ primary: getRecordName(record), secondary: findRecordBatchName(record.id) })),
    } : null,
    ungroupedCount > 0 ? {
      id: 'ungrouped',
      count: ungroupedCount,
      label: 'participants have not been assigned to a group',
      title: 'Participants awaiting group assignment',
      description: 'These participants are present in a contact batch but are not included in a learning group.',
      details: ungroupedRecords.map((record) => ({ primary: getRecordName(record), secondary: findRecordBatchName(record.id) })),
    } : null,
    batchesWithoutScores.length > 0 ? {
      id: 'missing-score-batch',
      count: batchesWithoutScores.length,
      label: 'contact batches do not have a score batch',
      title: 'Contact batches without scores',
      description: 'Create a score batch to begin tracking assessment completion for these cohorts.',
      details: batchesWithoutScores.map((batch) => ({ primary: batch.name, secondary: `${batch.records.length} participants · ${batch.groups?.length || 0} groups` })),
    } : null,
    overdueDeadlines > 0 ? {
      id: 'overdue-deadlines',
      count: overdueDeadlines,
      label: 'assessment deadlines are overdue',
      title: 'Overdue assessment deadlines',
      description: 'These assessment schedules have passed their effective deadline.',
      details: overdueDeadlineItems.map((deadline) => ({ primary: deadline.label, secondary: `${deadline.batchName} · Due ${formatShortDate(deadline.date)}` })),
    } : null,
  ].filter((item): item is AttentionItem => item !== null);

  const ongoingBatches = [...contactBatches]
    .sort((first, second) => new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime())
    .filter((batch) => batch.records.length > 0);
  const activeOngoingBatch = ongoingBatches[ongoingBatchIndex % Math.max(ongoingBatches.length, 1)];
  const batchCompletion = contactBatches.map((batch) => {
    const records = Array.from(new Map<string, DataRecord>(batch.records.map((record) => [record.id, record])).values());
    const scoreBatch = scoreBatches.find((item) => item.sourceContactBatchId === batch.id);
    const completedParticipants = records.filter((record) => (
      REQUIRED_SCORE_KEYS.every((key) => {
        const value = scoreBatch?.scores?.[record.id]?.[key]?.trim();
        if (!value) return false;
        const score = Number(value);
        return Number.isFinite(score) && score >= 0;
      })
    )).length;
    const incompleteParticipants = records.length - completedParticipants;
    return {
      batch,
      participantCount: records.length,
      completedParticipants,
      incompleteParticipants,
      completionPercentage: records.length
        ? Math.round((completedParticipants / records.length) * 100)
        : 0,
      hasScoreBatch: Boolean(scoreBatch),
    };
  });
  const selectedIncompleteBatch = batchCompletion.find((item) => item.batch.id === selectedIncompleteBatchId);
  const incompleteParticipants = selectedIncompleteBatch
    ? selectedIncompleteBatch.batch.records
      .filter((record) => !REQUIRED_SCORE_KEYS.every((key) => {
        const value = scoreBatches.find((item) => item.sourceContactBatchId === selectedIncompleteBatch.batch.id)?.scores?.[record.id]?.[key]?.trim();
        if (!value) return false;
        const score = Number(value);
        return Number.isFinite(score) && score >= 0;
      }))
      .filter((record, index, records) => records.findIndex((item) => item.id === record.id) === index)
    : [];

  useEffect(() => {
    if (ongoingBatches.length < 2) return;
    const interval = window.setInterval(() => {
      setOngoingBatchIndex((current) => (current + 1) % ongoingBatches.length);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [ongoingBatches.length]);

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            PRISM Workspace
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">
            Learning operations at a glance
          </h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">
            Monitor participant readiness, assessment progress, quiz activity, and deadlines across PRISM.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" leftIcon={<Database className="h-3.5 w-3.5" />} onClick={() => onNavigate('prism-contact-database')}>
            Manage contacts
          </Button>
          <Button variant="primary" size="sm" leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />} onClick={() => void loadOverview()} disabled={isLoading}>
            Refresh
          </Button>
        </div>
      </header>

      <section className="grid items-start grid-cols-1 gap-4 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="space-y-4">
          <div className="paper-sheet p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#57554F]">Participants</p>
              <Users className="h-4 w-4 text-[#85827A]" />
            </div>
            <p className="mt-3.5 text-3xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">{isLoading ? '...' : uniqueRecords.length.toLocaleString()}</p>
            <p className="mt-1 text-[11px] text-[#85827A]">Unique participants across all contact batches</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="paper-sheet p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#57554F]">Moodle online</p>
                <span className="h-2 w-2 rounded-full bg-[#0F6E66]" aria-hidden="true" />
              </div>
              <p className="mt-3.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">{isLoading ? '...' : moodleOnlineUsers === null ? 'Unavailable' : moodleOnlineUsers.toLocaleString()}</p>
              <p className="mt-1 text-[11px] text-[#85827A]">Active within last 5 minutes</p>
            </div>
            <div className="paper-sheet p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#57554F]">Active · 7 days</p>
                <Users className="h-3.5 w-3.5 text-[#85827A]" />
              </div>
              <p className="mt-3.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] tabular-nums">{isLoading ? '...' : moodleLast7DaysUsers === null ? 'Unavailable' : moodleLast7DaysUsers.toLocaleString()}</p>
              <p className="mt-1 text-[11px] text-[#85827A]">Unique Moodle users (7d)</p>
            </div>
          </div>
        </div>
        <div className="paper-sheet self-start">
          <div className="flex items-center justify-between border-b border-[#E6E4DF] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">Active Batches</h2>
              <p className="mt-0.5 text-xs text-[#57554F] tabular-nums">{contactBatches.length} ongoing {contactBatches.length === 1 ? 'batch' : 'batches'}</p>
            </div>
            <Database className="h-4 w-4 text-[#85827A]" />
          </div>
          {activeOngoingBatch ? (
            <div key={activeOngoingBatch.id} className="prism-batch-slide flex items-center gap-4 px-5 py-5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#161614]">{activeOngoingBatch.name}</p>
                <p className="mt-1 text-xs text-[#57554F] tabular-nums">{activeOngoingBatch.records.length} participants · Updated {formatUpdatedAt(activeOngoingBatch.updatedAt)}</p>
                <div className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-[#EFECE6]"><div className="h-full w-1/2 rounded-full bg-[#0F6E66]" /></div>
              </div>
            </div>
          ) : (
            <div className="px-5 py-6 text-xs text-[#85827A]">No ongoing batches yet.</div>
          )}
        </div>
      </section>

      <section className="paper-sheet p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#161614]">Quiz completion by batch</h2>
            <p className="mt-0.5 text-xs text-[#57554F]">Completion across all 11 required quizzes, with participants still needing to finish.</p>
          </div>
          <Users className="h-4 w-4 text-[#85827A]" />
        </div>
        <div className="mt-4 overflow-x-auto rounded-md border border-[#E6E4DF]">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[#E6E4DF] bg-[#F4F3EF] text-[10px] uppercase tracking-[0.12em] text-[#57554F]">
              <tr>
                <th className="px-4 py-3 font-semibold">Batch</th>
                <th className="px-4 py-3 text-right font-semibold">Participants</th>
                <th className="px-4 py-3 text-right font-semibold">Completed</th>
                <th className="px-4 py-3 text-right font-semibold">Incomplete</th>
                <th className="px-4 py-3 text-right font-semibold">Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {batchCompletion.map((item) => (
                <tr key={item.batch.id} className="hover:bg-[#FAF9F6] transition-colors">
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => onNavigate('prism-insights')} className="text-left font-semibold text-[#161614] hover:text-[#0F6E66] cursor-pointer">
                      {item.batch.name}
                    </button>
                    {!item.hasScoreBatch && <p className="mt-0.5 text-[11px] text-[#9A5B13]">Scores not available</p>}
                  </td>
                  <td className="px-4 py-3 text-right text-[#57554F] tabular-nums">{item.participantCount.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[#0F6E66] tabular-nums">{item.hasScoreBatch ? item.completedParticipants.toLocaleString() : '-'}</td>
                  <td className="px-4 py-3 text-right font-semibold text-[#9A5B13] tabular-nums">
                    {item.hasScoreBatch ? (
                      <button type="button" onClick={() => item.incompleteParticipants > 0 && setSelectedIncompleteBatchId(item.batch.id)} className={item.incompleteParticipants > 0 ? 'hover:underline cursor-pointer' : ''}>
                        {item.incompleteParticipants.toLocaleString()}
                      </button>
                    ) : '-'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {item.hasScoreBatch ? (
                      <span className={`font-semibold ${item.completionPercentage === 100 ? 'text-[#0F6E66]' : 'text-[#161614]'}`}>
                        {item.completionPercentage}%
                      </span>
                    ) : <span className="text-[#85827A]">-</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {batchCompletion.length === 0 && <p className="px-4 py-8 text-center text-xs text-[#85827A]">No contact batches available.</p>}
        </div>
      </section>

      <Modal
        isOpen={Boolean(selectedIncompleteBatch)}
        onClose={() => setSelectedIncompleteBatchId(null)}
        title="Participants with incomplete quizzes"
        description={selectedIncompleteBatch ? `${selectedIncompleteBatch.batch.name} · ${selectedIncompleteBatch.incompleteParticipants} participants still need to complete one or more quizzes.` : undefined}
        maxWidth="2xl"
      >
        <div className="max-h-[55vh] overflow-auto rounded-md border border-[#E6E4DF]">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="sticky top-0 border-b border-[#E6E4DF] bg-[#F4F3EF] text-[#57554F]">
              <tr>
                <th className="px-4 py-3 font-semibold">Participant</th>
                <th className="px-4 py-3 font-semibold">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFEA]">
              {incompleteParticipants.map((record) => (
                <tr key={record.id}>
                  <td className="px-4 py-3 font-medium text-[#161614]">{getRecordName(record)}</td>
                  <td className="px-4 py-3 text-[#57554F]">{getEmail(record) || 'Not available'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section className="paper-sheet lg:col-span-3">
          <div className="flex items-center justify-between border-b border-[#E6E4DF] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">Needs attention</h2>
              <p className="mt-0.5 text-xs text-[#57554F]">Items that may block participant progress</p>
            </div>
            <AlertCircle className="h-4 w-4 text-[#9A5B13]" />
          </div>
          <div className="p-3">
            {attentionItems.length > 0 ? attentionItems.map((item) => (
              <button key={item.id} type="button" onClick={() => setSelectedAttention(item)} className="group flex w-full items-center gap-3 rounded-md px-3 py-3 text-left hover:bg-[#FAF9F6] transition-colors cursor-pointer">
                <span className="flex h-7 min-w-7 items-center justify-center rounded-md border border-[#F0D9B5] bg-[#FDF6EB] px-1.5 text-xs font-semibold text-[#9A5B13] tabular-nums">{item.count}</span>
                <span className="flex-1 text-xs text-[#161614]">{item.label}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#85827A] group-hover:text-[#161614] group-hover:translate-x-0.5 transition-all" />
              </button>
            )) : (
              <div className="flex items-center gap-3 rounded-md border border-[#C9E2DC] bg-[#EEF5F3] px-4 py-4 text-xs text-[#0F6E66]">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> No blocking items found in the current PRISM data.
              </div>
            )}
          </div>
        </section>

        <section className="paper-sheet lg:col-span-2">
          <div className="flex items-center justify-between border-b border-[#E6E4DF] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">Upcoming deadlines</h2>
              <p className="mt-0.5 text-xs text-[#57554F]">Next scheduled assessment dates</p>
            </div>
            <CalendarClock className="h-4 w-4 text-[#85827A]" />
          </div>
          <div className="p-4">
            {upcomingDeadlines.length > 0 ? (
              <div className="space-y-2.5">
                {upcomingDeadlines.map((deadline) => (
                  <button key={deadline.id} type="button" onClick={() => onNavigate('prism-insights')} className="flex w-full items-start justify-between gap-3 rounded-md border border-[#E6E4DF] bg-[#FAF9F6] p-3 text-left hover:border-[#CFCBC3] hover:bg-white transition-colors cursor-pointer">
                    <div>
                      <p className="text-xs font-semibold text-[#161614]">{deadline.label}</p>
                      <p className="mt-1 max-w-48 truncate text-[11px] text-[#57554F]">{deadline.batchName}</p>
                    </div>
                    <div className="text-right">
                      <p className="whitespace-nowrap text-xs font-semibold text-[#161614] tabular-nums">{formatShortDate(deadline.date)}</p>
                      {deadline.hasExtension && <p className="mt-1 text-[10px] font-medium text-[#0F6E66]">Extended</p>}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-7 text-center text-xs text-[#85827A]">No upcoming deadlines have been scheduled.</div>
            )}
          </div>
        </section>
      </div>

      <section className="paper-sheet">
        <div className="flex items-center justify-between border-b border-[#E6E4DF] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#161614]">Latest contact batch</h2>
            <p className="mt-0.5 text-xs text-[#57554F]">The most recently updated participant workspace</p>
          </div>
          <button type="button" onClick={() => onNavigate('prism-contact-database')} className="flex items-center gap-1.5 text-xs font-semibold text-[#57554F] hover:text-[#161614] cursor-pointer">
            View all <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        {latestBatch ? (
          <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-[#161614]">{latestBatch.name}</h3>
                <span className="rounded-md border border-[#E6E4DF] bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-medium text-[#57554F]">Updated {formatUpdatedAt(latestBatch.updatedAt)}</span>
              </div>
              <p className="mt-1 text-xs text-[#57554F]">{latestBatch.description}</p>
              <div className="mt-4 max-w-xl">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#57554F]">
                  <span>Group assignment</span><span className="tabular-nums">{latestBatchGroupedCount} of {latestBatch.records.length} participants</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EFECE6]"><div className="h-full rounded-full bg-[#0F6E66]" style={{ width: `${latestBatchProgress}%` }} /></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:min-w-48">
              <div className="rounded-md border border-[#E6E4DF] bg-[#FAF9F6] p-3"><p className="text-lg font-semibold text-[#161614] tabular-nums">{latestBatch.records.length}</p><p className="text-[11px] text-[#57554F]">Participants</p></div>
              <div className="rounded-md border border-[#E6E4DF] bg-[#FAF9F6] p-3"><p className="text-lg font-semibold text-[#161614] tabular-nums">{latestBatchGroupCount}</p><p className="text-[11px] text-[#57554F]">Groups</p></div>
            </div>
          </div>
        ) : (
          <div className="px-5 py-10 text-center">
            <p className="text-xs text-[#85827A]">No contact batches yet.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => onNavigate('prism-contact-database')}>Create the first batch</Button>
          </div>
        )}
      </section>

      <Modal
        isOpen={Boolean(selectedAttention)}
        onClose={() => setSelectedAttention(null)}
        title={selectedAttention?.title}
        description={selectedAttention?.description}
        maxWidth="xl"
      >
        <div className="max-h-[55vh] overflow-y-auto rounded-md border border-[#E6E4DF]">
          <div className="sticky top-0 flex items-center justify-between border-b border-[#E6E4DF] bg-[#F4F3EF] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#57554F]">
            <span>Item</span>
            <span className="tabular-nums">{selectedAttention?.count || 0} total</span>
          </div>
          <div className="divide-y divide-[#F0EFEA]">
            {selectedAttention?.details.map((detail, index) => (
              <div key={`${detail.primary}-${index}`} className="px-4 py-3">
                <p className="text-xs font-semibold text-[#161614]">{detail.primary}</p>
                <p className="mt-1 text-[11px] text-[#57554F]">{detail.secondary}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="secondary" size="sm" onClick={() => setSelectedAttention(null)}>Close</Button>
        </div>
      </Modal>
    </div>
  );
};
