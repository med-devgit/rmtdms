import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Database,
  FileSpreadsheet,
  Plus,
  Moon,
  Sun,
  SunMedium,
  Sunrise,
  Sunset,
  Trash2,
  Upload,
  Users,
  Clock3,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react";
import Papa from "papaparse";
import * as XLSX from "@e965/xlsx";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { Modal } from "../components/common/Modal";
import { YearFolderView, YearFolderSummary } from "../components/common/YearFolderView";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";
import { getBatchYear } from "../lib/utils";
import { ContactBatch, DataRecord } from "../types";

interface ParticipantStatistics {
  recordId: string;
  name: string;
  email: string;
  totalLoginCount: number;
  mostCommonLoginHour: string;
  averageLoginTime: string;
  loginPeriodCounts: Record<LoginPeriod, number>;
  loginDayCounts: Record<string, number>;
}

type LoginPeriod =
  | "Early Morning"
  | "Morning"
  | "Afternoon"
  | "Evening"
  | "Late-Night";

const LOGIN_PERIODS: LoginPeriod[] = [
  "Early Morning",
  "Morning",
  "Afternoon",
  "Evening",
  "Late-Night",
];
const LOGIN_PERIOD_ICONS: Record<LoginPeriod, React.ElementType> = {
  "Early Morning": Sunrise,
  Morning: Sun,
  Afternoon: SunMedium,
  Evening: Sunset,
  "Late-Night": Moon,
};

interface GroupStatistics {
  id: string;
  name: string;
  participants: ParticipantStatistics[];
}

interface StatisticsBatch {
  id: string;
  name: string;
  description: string;
  sourceContactBatchId: string;
  groups: GroupStatistics[];
  updatedAt: string;
  year?: number;
}

interface ScoreBatch {
  id: string;
  sourceContactBatchId: string;
  scores: Record<string, Record<string, string>>;
}

const REQUIRED_SCORE_KEYS = [
  "EB:Pre Test",
  "EB:Mod 1",
  "EB:Mod 2",
  "EB:Post Test",
  "Intro Course:Pre Test",
  "Intro Course:Mod 2",
  "Intro Course:Mod 3",
  "Intro Course:Mod 4",
  "Intro Course:Mod 5",
  "Intro Course:Mod 6",
  "Intro Course:Post Test",
];

interface ParsedStatistics {
  byRecordId: Map<
    string,
    Omit<ParticipantStatistics, "recordId" | "name" | "email">
  >;
  matchedCount: number;
  unmatchedCount: number;
  sourceRowCount: number;
}

type LoginAccumulator = {
  logins: Date[];
  periodCounts: Record<LoginPeriod, number>;
  dayCounts: Record<string, number>;
};

const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");
const normalizeName = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const ignoredNameTokens = new Set([
  "atty",
  "dr",
  "engr",
  "jr",
  "mr",
  "mrs",
  "ms",
  "prof",
  "sr",
]);

const getNameTokens = (value: string) =>
  normalizeName(value)
    .split(" ")
    .filter((token) => token.length > 1 && !ignoredNameTokens.has(token));

const getNameTokenKey = (value: string) =>
  [...new Set(getNameTokens(value))].sort().join("|");

const getParticipantIdentity = (record: DataRecord) => {
  const email = getEmail(record);
  return email ? `email:${email}` : `name:${normalizeName(getName(record))}`;
};

const namesAreCompatible = (first: string, second: string) => {
  const firstTokens = new Set(getNameTokens(first));
  const secondTokens = new Set(getNameTokens(second));
  if (firstTokens.size < 2 || secondTokens.size < 2) return false;
  const sharedCount = [...firstTokens].filter((token) => secondTokens.has(token)).length;
  return sharedCount === Math.min(firstTokens.size, secondTokens.size);
};

const getEditDistance = (first: string, second: string) => {
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let firstIndex = 1; firstIndex <= first.length; firstIndex += 1) {
    const current = [firstIndex];
    for (let secondIndex = 1; secondIndex <= second.length; secondIndex += 1) {
      current[secondIndex] = Math.min(
        current[secondIndex - 1] + 1,
        previous[secondIndex] + 1,
        previous[secondIndex - 1] +
          (first[firstIndex - 1] === second[secondIndex - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[second.length];
};

const namesAreFuzzyCompatible = (first: string, second: string) => {
  const firstTokens = getNameTokens(first);
  const secondTokens = getNameTokens(second);
  if (firstTokens.length < 2 || secondTokens.length < 2) return false;
  const [shorter, longer] =
    firstTokens.length <= secondTokens.length
      ? [firstTokens, secondTokens]
      : [secondTokens, firstTokens];
  const remaining = [...longer];
  return shorter.every((token) => {
    const matchIndex = remaining.findIndex(
      (candidate) =>
        candidate === token ||
        (token.length >= 4 &&
          candidate.length >= 4 &&
          getEditDistance(token, candidate) <= 1),
    );
    if (matchIndex < 0) return false;
    remaining.splice(matchIndex, 1);
    return true;
  });
};

const getUploadedField = (
  row: Record<string, unknown>,
  aliases: string[],
) => {
  const normalizedAliases = aliases.map(normalize);
  const exactValue = normalizedAliases
    .map((alias) => row[alias])
    .find((value) => String(value ?? "").trim());
  if (exactValue !== undefined) return String(exactValue).trim();
  const includedValue = Object.entries(row).find(
    ([key, value]) =>
      normalizedAliases.some((alias) => key.includes(alias)) &&
      String(value ?? "").trim(),
  )?.[1];
  return String(includedValue ?? "").trim();
};

const getField = (record: DataRecord, aliases: string[]) => {
  const fields = Object.entries(record.customFields || {}).map(
    ([key, value]) => [normalize(key), String(value || "").trim()] as const,
  );
  return (
    aliases
      .map(normalize)
      .map(
        (alias) =>
          fields.find(([key]) => key === alias || key.includes(alias))?.[1],
      )
      .find(Boolean) || ""
  );
};

const getName = (record: DataRecord) =>
  getField(record, [
    "Name (Given Name/s, Middle Initial, Last Name)",
    "Focal name (First Name, Middle Initial, Surname)",
    "Full Name",
    "Contact Name",
    "Name",
  ]) ||
  record.name ||
  "Unnamed participant";

const getNameAliases = (record: DataRecord) => {
  const importedNames = Object.entries(record.customFields || {})
    .filter(([key, value]) => normalize(key).includes("name") && String(value || "").trim())
    .map(([, value]) => String(value).trim());
  return [...new Set([getName(record), record.name, ...importedNames].filter(Boolean))];
};

const getEmail = (record: DataRecord) => {
  const exactEmailAddress =
    Object.entries(record.customFields || {}).find(
      ([key]) => normalize(key) === "emailaddress",
    )?.[1] || "";
  const value = String(
    exactEmailAddress || getField(record, ["Email"]) || record.email || "",
  ).trim();
  return (
    value
      .match(
        /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i,
      )?.[0]
      .toLowerCase() || ""
  );
};

const parseNumber = (value: unknown) => {
  const match = String(value ?? "")
    .replace(/,/g, "")
    .match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
};

const formatSpreadsheetTime = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (!text) return "Not available";
  const time = text.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (time) {
    const hours = Number(time[1]);
    const minutes = Number(time[2]);
    const seconds = time[3] ? Number(time[3]) : 0;
    if (hours >= 0 && hours < 24 && minutes < 60 && seconds < 60) {
      return `${String(hours).padStart(2, "0")}:${time[2]}${time[3] ? `:${time[3]}` : ""}`;
    }
  }
  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric >= 0 && numeric < 1) {
    const seconds = Math.round(numeric * 86400) % 86400;
    return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }
  return text;
};

const parseLogTime = (value: string) => {
  const match = value.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2}):(\d{2})/,
  );
  if (!match) return null;
  const year =
    Number(match[3]) < 100 ? 2000 + Number(match[3]) : Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = Number(match[6]);
  if (hours >= 24 || minutes >= 60 || seconds >= 60) return null;
  const date = new Date(
    year,
    Number(match[2]) - 1,
    Number(match[1]),
    hours,
    minutes,
    seconds,
  );
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== Number(match[2]) - 1 ||
    date.getDate() !== Number(match[1])
  ) return null;
  return date;
};

const formatDayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const formatDayLabel = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return "Not available";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
};
const getLoginPeriod = (hour: number): LoginPeriod => {
  if (hour <= 6) return "Early Morning";
  if (hour < 12) return "Morning";
  if (hour < 18) return "Afternoon";
  if (hour < 22) return "Evening";
  return "Late-Night";
};
const getCommonLoginPeriod = (value: string): LoginPeriod | null => {
  const match = value.match(/^(\d{1,2}):\d{2}(?::\d{2})?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  return hour >= 0 && hour <= 23 ? getLoginPeriod(hour) : null;
};
const emptyPeriodCounts = (): Record<LoginPeriod, number> => ({
  "Early Morning": 0,
  Morning: 0,
  Afternoon: 0,
  Evening: 0,
  "Late-Night": 0,
});
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Recently updated"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
};

type LegacyStatisticsGroup = {
  id: string;
  name: string;
  records?: DataRecord[];
};
type PersistedStatisticsBatch = Omit<StatisticsBatch, "groups"> & {
  groups?: Array<GroupStatistics | LegacyStatisticsGroup>;
};

const normalizeStatisticsBatch = (
  batch: PersistedStatisticsBatch,
  contactBatches: ContactBatch[],
) => {
  let migrated = false;
  const sourceBatch = contactBatches.find(
    (contactBatch) => contactBatch.id === batch.sourceContactBatchId,
  );
  const sourceRecords = new Map(
    (sourceBatch?.groups || [])
      .flatMap((group) => group.records)
      .map((record) => [record.id, record]),
  );
  const groups = (batch.groups || []).map((group) => {
    if ("participants" in group && Array.isArray(group.participants)) {
      const participants = group.participants.map((participant) => {
        const sourceRecord = sourceRecords.get(participant.recordId);
        const email =
          participant.email ?? (sourceRecord ? getEmail(sourceRecord) : "");
        const averageLoginTime =
          participant.averageLoginTime || "Not available";
        const loginPeriodCounts = participant.loginPeriodCounts || emptyPeriodCounts();
        const loginDayCounts = participant.loginDayCounts || {};
        if (
          participant.email === undefined ||
          !participant.averageLoginTime ||
          !participant.loginPeriodCounts ||
          !participant.loginDayCounts
        )
          migrated = true;
        return { ...participant, email, averageLoginTime, loginPeriodCounts, loginDayCounts };
      });
      return { ...group, participants };
    }
    migrated = true;
    const legacyRecords =
      "records" in group && Array.isArray(group.records) ? group.records : [];
    return {
      id: group.id,
      name: group.name,
      participants: legacyRecords.map((record) => ({
        recordId: record.id,
        name: getName(record),
        email: getEmail(record),
        totalLoginCount: 0,
        mostCommonLoginHour: "Not available",
        averageLoginTime: "Not available",
        loginPeriodCounts: emptyPeriodCounts(),
        loginDayCounts: {},
      })),
    };
  });
  return { batch: { ...batch, groups } as StatisticsBatch, migrated };
};

const summarizeLoginEvents = (events: LoginAccumulator) => {
  const loginHours = events.logins.map(
    (login) => `${String(login.getHours()).padStart(2, "0")}:00`,
  );
  const hourCounts = loginHours.reduce<Record<string, number>>(
    (result, hour) => {
      result[hour] = (result[hour] || 0) + 1;
      return result;
    },
    {},
  );
  const commonTime = Object.entries(hourCounts).sort(
    (first, second) =>
      second[1] - first[1] || first[0].localeCompare(second[0]),
  )[0]?.[0];
  const averageSeconds = events.logins.length
    ? Math.round(
        events.logins.reduce(
          (total, login) =>
            total +
            login.getHours() * 3600 +
            login.getMinutes() * 60 +
            login.getSeconds(),
          0,
        ) / events.logins.length,
      )
    : null;
  const averageLoginTime =
    averageSeconds === null
      ? "Not available"
      : `${String(Math.floor(averageSeconds / 3600)).padStart(2, "0")}:00`;
  return {
    totalLoginCount: events.logins.length,
    mostCommonLoginHour: commonTime || "Not available",
    averageLoginTime,
    loginPeriodCounts: events.periodCounts,
    loginDayCounts: events.dayCounts,
  };
};

const buildGroupStatistics = (
  source: ContactBatch,
  parsed: ParsedStatistics,
): GroupStatistics[] => {
  const seenIdentities = new Set<string>();
  return (source.groups || []).map((group) => ({
    id: group.id,
    name: group.name,
    participants: group.records.flatMap((record) => {
      const identity = getParticipantIdentity(record);
      if (seenIdentities.has(identity)) return [];
      seenIdentities.add(identity);
      const statistics = parsed.byRecordId.get(record.id);
      return [{
        recordId: record.id,
        name: getName(record),
        email: getEmail(record),
        totalLoginCount: statistics?.totalLoginCount || 0,
        mostCommonLoginHour: statistics?.mostCommonLoginHour || "Not available",
        averageLoginTime: statistics?.averageLoginTime || "Not available",
        loginPeriodCounts: statistics?.loginPeriodCounts || emptyPeriodCounts(),
        loginDayCounts: statistics?.loginDayCounts || {},
      }];
    }),
  }));
};

const getWeightedAverageLoginTime = (participants: ParticipantStatistics[]) => {
  let weightedSeconds = 0;
  let loginCount = 0;
  participants.forEach((participant) => {
    const match = participant.averageLoginTime.match(
      /^(\d{2}):(\d{2})(?::(\d{2}))?$/,
    );
    if (!match || participant.totalLoginCount <= 0) return;
    weightedSeconds +=
      (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0)) *
      participant.totalLoginCount;
    loginCount += participant.totalLoginCount;
  });
  if (!loginCount) return "Not available";
  const average = Math.round(weightedSeconds / loginCount);
  return `${String(Math.floor(average / 3600)).padStart(2, "0")}:${String(Math.floor((average % 3600) / 60)).padStart(2, "0")}:${String(average % 60).padStart(2, "0")}`;
};

const formatHourOnly = (value: string) => {
  const time = timeToHours(value);
  return time === null ? "Not available" : `${String(Math.floor(time)).padStart(2, "0")}:00`;
};

const timeToHours = (value: string) => {
  const match = value.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  return Number(match[1]) + Number(match[2]) / 60 + Number(match[3] || 0) / 3600;
};

const getAveragePeakLoginTime = (participants: ParticipantStatistics[]) => {
  const peakTimes = participants
    .map((participant) => timeToHours(participant.mostCommonLoginHour))
    .filter((time): time is number => time !== null);
  if (!peakTimes.length) return "Not available";
  const averageHour = peakTimes.reduce((total, time) => total + time, 0) / peakTimes.length;
  return `${String(Math.floor(averageHour)).padStart(2, "0")}:00`;
};

const getAverageLoginTimeHours = (participants: ParticipantStatistics[]) => {
  return formatHourOnly(getWeightedAverageLoginTime(participants));
};

const getAverageLoginCount = (participants: ParticipantStatistics[]) => {
  if (!participants.length) return "Not available";
  const totalLogins = participants.reduce(
    (total, participant) => total + participant.totalLoginCount,
    0,
  );
  return (totalLogins / participants.length).toFixed(2);
};

const getModeLoginCount = (participants: ParticipantStatistics[]) => {
  if (!participants.length) return "Not available";
  const activeParticipants = participants.filter(
    (participant) => participant.totalLoginCount > 0,
  );
  const sourceParticipants = activeParticipants.length
    ? activeParticipants
    : participants;
  const frequency = sourceParticipants.reduce<Record<number, number>>(
    (counts, participant) => {
      counts[participant.totalLoginCount] =
        (counts[participant.totalLoginCount] || 0) + 1;
      return counts;
    },
    {},
  );
  return Object.entries(frequency).sort(
    (first, second) =>
      second[1] - first[1] || Number(first[0]) - Number(second[0]),
  )[0]?.[0] || "Not available";
};

const getQuizProgress = (
  recordIds: string[],
  scoreBatch: ScoreBatch | undefined,
) => {
  if (!scoreBatch) return { completed: 0, total: REQUIRED_SCORE_KEYS.length };
  const completed = REQUIRED_SCORE_KEYS.filter((key) =>
    recordIds.some((recordId) => {
      const value = scoreBatch.scores?.[recordId]?.[key]?.trim();
      if (!value) return false;
      const score = Number(value);
      return Number.isFinite(score) && score >= 0;
    }),
  ).length;
  return { completed, total: REQUIRED_SCORE_KEYS.length };
};

const getPeakLoginDay = (participants: ParticipantStatistics[]) => {
  const dayTotals = participants.reduce<Record<string, number>>((result, participant) => {
    Object.entries(participant.loginDayCounts || {}).forEach(([day, count]) => {
      result[day] = (result[day] || 0) + count;
    });
    return result;
  }, {});
  const peakDay = Object.entries(dayTotals).sort(
    (first, second) => second[1] - first[1] || first[0].localeCompare(second[0]),
  )[0]?.[0];
  return peakDay ? formatDayLabel(peakDay) : "Not available";
};

const getUniqueParticipants = (participants: ParticipantStatistics[]) => {
  const unique = new Map<string, ParticipantStatistics>();
  participants.forEach((participant) => {
    const existing = unique.get(participant.recordId);
    if (!existing || participant.totalLoginCount > existing.totalLoginCount) {
      unique.set(participant.recordId, participant);
    }
  });
  return [...unique.values()];
};

export const PrismStatisticsPage: React.FC = () => {
  const { success, error } = useToast();
  const [contactBatches, setContactBatches] = useState<ContactBatch[]>([]);
  const [statisticsBatches, setStatisticsBatches] = useState<StatisticsBatch[]>(
    [],
  );
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [scoreBatches, setScoreBatches] = useState<ScoreBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [sourceBatchId, setSourceBatchId] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isParsing, setIsParsing] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [parsedStatistics, setParsedStatistics] =
    useState<ParsedStatistics | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [activeBatchView, setActiveBatchView] = useState<"participants" | "statistics">("participants");

  const loadData = async () => {
    setIsLoading(true);
    const [contacts, statistics, scores] = await Promise.allSettled([
      api.getBatches(),
      api.getStatisticsBatches(),
      api.getScoreBatches(),
    ]);
    const savedContactBatches =
      contacts.status === "fulfilled" ? contacts.value : [];
    setContactBatches(savedContactBatches);
    const savedBatches =
      statistics.status === "fulfilled"
        ? (statistics.value as StatisticsBatch[])
        : [];
    const normalizedBatches = savedBatches.map((batch) =>
      normalizeStatisticsBatch(batch, savedContactBatches),
    );
    setStatisticsBatches(normalizedBatches.map((item) => item.batch));
    setScoreBatches(
      scores.status === "fulfilled" ? (scores.value as ScoreBatch[]) : [],
    );
    normalizedBatches
      .filter((item) => item.migrated)
      .forEach((item) => void api.saveStatisticsBatch(item.batch));
    setIsLoading(false);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const selectedBatch = statisticsBatches.find(
    (batch) => batch.id === selectedBatchId,
  );
  const selectedSourceBatch = contactBatches.find(
    (batch) => batch.id === sourceBatchId,
  );
  const availableContactBatches = contactBatches.filter(
    (batch) =>
      (batch.groups?.length || 0) > 0 &&
      !statisticsBatches.some((item) => item.sourceContactBatchId === batch.id),
  );

  const getParticipantIndex = (batch: ContactBatch) => {
    const sourceRecords = Array.from(
      new Map<string, DataRecord>(
        (batch.groups || [])
          .flatMap((group) => group.records)
          .map((record) => [record.id, record]),
      ).values(),
    );
    const canonicalByIdentity = new Map<string, DataRecord>();
    sourceRecords.forEach((record) => {
      const identity = getParticipantIdentity(record);
      if (!canonicalByIdentity.has(identity)) canonicalByIdentity.set(identity, record);
    });
    const records = [...canonicalByIdentity.values()];
    const names = new Map<string, DataRecord[]>();
    const tokenNames = new Map<string, DataRecord[]>();
    const emails = new Map<string, DataRecord>();
    const addNameCandidate = (index: Map<string, DataRecord[]>, key: string, record: DataRecord) => {
      if (!key) return;
      const candidates = index.get(key) || [];
      if (!candidates.some((candidate) => candidate.id === record.id)) {
        index.set(key, [...candidates, record]);
      }
    };
    sourceRecords.forEach((sourceRecord) => {
      const record = canonicalByIdentity.get(getParticipantIdentity(sourceRecord)) || sourceRecord;
      getNameAliases(sourceRecord).forEach((alias) => {
        addNameCandidate(names, normalizeName(alias), record);
        addNameCandidate(tokenNames, getNameTokenKey(alias), record);
      });
      const email = getEmail(sourceRecord);
      if (email) emails.set(email, record);
    });
    return { records, names, tokenNames, emails };
  };

  const resolveParticipant = (
    index: ReturnType<typeof getParticipantIndex>,
    rawName: string,
    rawEmail: string,
  ) => {
    const emailMatch = rawEmail ? index.emails.get(rawEmail) : undefined;
    if (emailMatch) return emailMatch;
    const exactMatches = index.names.get(normalizeName(rawName)) || [];
    if (exactMatches.length === 1) return exactMatches[0];
    const tokenMatches = index.tokenNames.get(getNameTokenKey(rawName)) || [];
    if (tokenMatches.length === 1) return tokenMatches[0];
    const compatibleRecords = index.records.filter((record) =>
      getNameAliases(record).some((alias) => namesAreCompatible(alias, rawName)),
    );
    if (compatibleRecords.length === 1) return compatibleRecords[0];
    const fuzzyRecords = index.records.filter((record) =>
      getNameAliases(record).some((alias) => namesAreFuzzyCompatible(alias, rawName)),
    );
    return fuzzyRecords.length === 1 ? fuzzyRecords[0] : undefined;
  };

  const parseCsvLogs = (file: File, source: ContactBatch) =>
    new Promise<ParsedStatistics>((resolve, reject) => {
      const participantIndex = getParticipantIndex(source);
      const eventsByRecord = new Map<string, LoginAccumulator>();
      const unmatchedNames = new Set<string>();
      let sourceRowCount = 0;
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: true,
        chunk: (results) => {
          results.data.forEach((row) => {
            sourceRowCount += 1;
            const component = String(row.Component || "")
              .trim()
              .toLowerCase();
            const eventName = String(row["Event name"] || "")
              .trim()
              .toLowerCase();
            if (component !== "system" || eventName !== "user has logged in")
              return;
            const rawName = String(row["User full name"] || "").trim();
            const rawEmail = String(
              row.Email || row["Email address"] || row["User email"] || "",
            )
              .trim()
              .toLowerCase();
            const record = resolveParticipant(participantIndex, rawName, rawEmail);
            if (!record) {
              if (rawName) unmatchedNames.add(normalizeName(rawName));
              return;
            }
            const time = parseLogTime(String(row.Time || ""));
            if (!time) return;
            const events = eventsByRecord.get(record.id) || {
              logins: [],
              periodCounts: emptyPeriodCounts(),
              dayCounts: {},
            };
            events.logins.push(time);
            const period = getLoginPeriod(time.getHours());
            events.periodCounts[period] += 1;
            const day = formatDayKey(time);
            events.dayCounts[day] = (events.dayCounts[day] || 0) + 1;
            eventsByRecord.set(record.id, events);
          });
        },
        complete: () => {
          const byRecordId = new Map<
            string,
            Omit<ParticipantStatistics, "recordId" | "name" | "email">
          >();
          eventsByRecord.forEach((events, recordId) =>
            byRecordId.set(recordId, summarizeLoginEvents(events)),
          );
          resolve({
            byRecordId,
            matchedCount: byRecordId.size,
            unmatchedCount: unmatchedNames.size,
            sourceRowCount,
          });
        },
        error: (parseError) => reject(parseError),
      });
    });

  const parseExcelSummary = async (
    file: File,
    source: ContactBatch,
  ): Promise<ParsedStatistics> => {
    const participantIndex = getParticipantIndex(source);
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet)
      return {
        byRecordId: new Map(),
        matchedCount: 0,
        unmatchedCount: 0,
        sourceRowCount: 0,
      };
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: "",
    });
    const byRecordId = new Map<
      string,
      Omit<ParticipantStatistics, "recordId" | "name" | "email">
    >();
    let unmatchedCount = 0;
    rows.forEach((rawRow) => {
      const row = Object.entries(rawRow).reduce<Record<string, unknown>>(
        (result, [key, value]) => {
          result[normalize(key)] = value;
          return result;
        },
        {},
      );
      const uploadedEmail = getUploadedField(row, [
        "Email Address",
        "User Email",
        "Email",
      ]).toLowerCase();
      const record = resolveParticipant(
        participantIndex,
        getUploadedField(row, [
          "Participant Name",
          "User Full Name",
          "Full Name",
          "Username",
          "Name",
        ]),
        uploadedEmail,
      );
      if (!record) {
        unmatchedCount += 1;
        return;
      }
      byRecordId.set(record.id, {
        totalLoginCount: parseNumber(row.totallogincount ?? row.logincount),
        mostCommonLoginHour: formatSpreadsheetTime(row.mostcommonloginhour),
        averageLoginTime: formatSpreadsheetTime(
          row.avelogintimeperuser ??
            row.averagelogintime ??
            row.averagelogintimeperuser,
        ),
        loginPeriodCounts: (() => {
          const counts = emptyPeriodCounts();
          const time = formatSpreadsheetTime(row.mostcommonloginhour);
          const hour = Number(time.slice(0, 2));
          if (Number.isFinite(hour) && hour >= 0 && hour < 24) {
            counts[getLoginPeriod(hour)] = parseNumber(row.totallogincount ?? row.logincount);
          }
          return counts;
        })(),
        loginDayCounts: {},
      });
    });
    return {
      byRecordId,
      matchedCount: byRecordId.size,
      unmatchedCount,
      sourceRowCount: rows.length,
    };
  };

  const handleFile = async (file: File) => {
    if (!selectedSourceBatch || !/\.(csv|xlsx|xls)$/i.test(file.name)) {
      error(
        "Unsupported upload",
        "Choose a Contact Database batch, then upload a CSV, XLSX, or XLS file.",
      );
      return;
    }
    setIsParsing(true);
    setUploadedFileName(file.name);
    setParsedStatistics(null);
    try {
      const result = /\.csv$/i.test(file.name)
        ? await parseCsvLogs(file, selectedSourceBatch)
        : await parseExcelSummary(file, selectedSourceBatch);
      setParsedStatistics(result);
      if (result.matchedCount === 0)
        error(
          "No participants matched",
          "Names in the file did not match participants in the selected generated groups.",
        );
      else
        success(
          "Statistics prepared",
          `Matched ${result.matchedCount} generated-group participants. Raw uploaded rows will not be saved.`,
        );
    } catch (reason) {
      setUploadedFileName("");
      error(
        "Unable to process file",
        reason instanceof Error
          ? reason.message
          : "Check the spreadsheet structure and try again.",
      );
    } finally {
      setIsParsing(false);
    }
  };

  const resetAddForm = () => {
    setShowAddBatch(false);
    setSourceBatchId("");
    setUploadedFileName("");
    setParsedStatistics(null);
  };

  const handleCreateBatch = async () => {
    if (!selectedSourceBatch?.groups?.length || !parsedStatistics?.matchedCount)
      return;
    const groups = buildGroupStatistics(selectedSourceBatch, parsedStatistics);
    const targetYear = selectedYear ?? getBatchYear(selectedSourceBatch);
    const batch: StatisticsBatch = {
      id: `statistics-${Date.now()}`,
      name: `${selectedSourceBatch.name} Statistics`,
      description: `Login statistics derived for ${selectedSourceBatch.groups.length} generated groups`,
      sourceContactBatchId: selectedSourceBatch.id,
      groups,
      updatedAt: new Date().toISOString(),
      year: targetYear,
    };
    setSelectedYear(targetYear);
    setStatisticsBatches((current) => [batch, ...current]);
    setSelectedBatchId(batch.id);
    resetAddForm();
    try {
      await api.saveStatisticsBatch(batch);
      success(
        "Statistics batch created",
        "Only the derived participant statistics were stored.",
      );
    } catch {
      error(
        "Statistics were not saved",
        "The batch is visible for this session, but the server could not persist it.",
      );
    }
  };

  const handleReupload = async (file: File) => {
    if (!selectedBatch) return;
    const source = contactBatches.find(
      (batch) => batch.id === selectedBatch.sourceContactBatchId,
    );
    if (!source?.groups?.length || !/\.(csv|xlsx|xls)$/i.test(file.name)) {
      error(
        "Unable to update statistics",
        "The source generated groups are unavailable or the file type is unsupported.",
      );
      return;
    }
    setIsParsing(true);
    try {
      const parsed = /\.csv$/i.test(file.name)
        ? await parseCsvLogs(file, source)
        : await parseExcelSummary(file, source);
      if (!parsed.matchedCount) {
        error(
          "No participants matched",
          "No uploaded names or emails matched the source generated groups.",
        );
        return;
      }
      const updatedBatch: StatisticsBatch = {
        ...selectedBatch,
        groups: buildGroupStatistics(source, parsed),
        updatedAt: new Date().toISOString(),
      };
      setStatisticsBatches((current) =>
        current.map((batch) =>
          batch.id === updatedBatch.id ? updatedBatch : batch,
        ),
      );
      await api.saveStatisticsBatch(updatedBatch);
      success(
        "Statistics updated",
        `Reprocessed ${parsed.sourceRowCount.toLocaleString()} rows and matched ${parsed.matchedCount} participants.`,
      );
    } catch (reason) {
      error(
        "Unable to update statistics",
        reason instanceof Error
          ? reason.message
          : "Check the file and try again.",
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleDeleteBatch = async () => {
    if (!selectedBatch) return;
    await api.deleteStatisticsBatch(selectedBatch.id).catch(() => undefined);
    setStatisticsBatches((current) =>
      current.filter((batch) => batch.id !== selectedBatch.id),
    );
    setSelectedBatchId(null);
    setShowDelete(false);
  };

  if (selectedBatch) {
    const participants = getUniqueParticipants(
      selectedBatch.groups.flatMap((group) => group.participants),
    );
    const activeParticipants = participants.filter(
      (participant) => participant.totalLoginCount > 0,
    );
    const totalLogins = participants.reduce(
      (total, participant) => total + participant.totalLoginCount,
      0,
    );
    const averageLoginTime = getWeightedAverageLoginTime(participants);
    const sortedActiveParticipants = [...activeParticipants].sort(
      (first, second) => second.totalLoginCount - first.totalLoginCount,
    );
    const mostActiveParticipant = sortedActiveParticipants[0];
    const modeLoginCount = getModeLoginCount(participants);
    const modeThreshold = Number(modeLoginCount);
    const linkedScoreBatch = scoreBatches.find(
      (batch) => batch.sourceContactBatchId === selectedBatch.sourceContactBatchId,
    );
    const sourceBatch = contactBatches.find(
      (batch) => batch.id === selectedBatch.sourceContactBatchId,
    );
    const sourceRecordIdsByEmail = (sourceBatch?.groups || [])
      .flatMap((group) => group.records)
      .reduce<Map<string, string[]>>((result, record) => {
        const email = getEmail(record);
        if (email) result.set(email, [...(result.get(email) || []), record.id]);
        return result;
      }, new Map());
    const sourceRecordIdsByName = (sourceBatch?.groups || [])
      .flatMap((group) => group.records)
      .reduce<Map<string, string[]>>((result, record) => {
        getNameAliases(record).forEach((name) => {
          const key = normalizeName(name);
          result.set(key, [...new Set([...(result.get(key) || []), record.id])]);
        });
        return result;
      }, new Map());
    const groupNameByParticipantId = new Map(
      selectedBatch.groups.flatMap((group) =>
        group.participants.map((participant) => [participant.recordId, group.name] as const),
      ),
    );
    const leastActiveParticipants = Number.isFinite(modeThreshold)
      ? participants
          .filter((participant) => {
            return participant.totalLoginCount > 0 && participant.totalLoginCount < modeThreshold;
          })
          .map((participant) => {
            const recordIds = participant.email
              ? sourceRecordIdsByEmail.get(participant.email.toLowerCase()) || []
              : sourceRecordIdsByName.get(normalizeName(participant.name)) || [];
            return {
              ...participant,
              groupName: groupNameByParticipantId.get(participant.recordId) || "Not available",
              quizProgress: getQuizProgress(
                recordIds.length ? recordIds : [participant.recordId],
                linkedScoreBatch,
              ),
            };
          })
          .filter(
            (participant) =>
              participant.quizProgress.completed < participant.quizProgress.total,
          )
          .sort(
            (first, second) =>
              first.totalLoginCount - second.totalLoginCount ||
              first.name.localeCompare(second.name),
          )
      : [];
    const peakLoginDay = getPeakLoginDay(participants);
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedBatchId(null)}
          className="flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Statistics
        </button>
        <section className="paper-sheet p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
                PRISM Statistics
              </p>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614]">
                {selectedBatch.name}
              </h1>
              <p className="mt-1 text-xs text-[#57554F]">
                {selectedBatch.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-800 hover:border-neutral-300 hover:bg-neutral-50 ${isParsing ? "pointer-events-none opacity-50" : ""}`}>
                <Upload className={`h-3.5 w-3.5 ${isParsing ? "animate-pulse" : ""}`} />
                {isParsing ? "Updating..." : "Re-upload data"}
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  disabled={isParsing}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleReupload(file);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
              <Button
                variant="destructive"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => setShowDelete(true)}
              >
                Delete batch
              </Button>
            </div>
          </div>
        </section>
        {activeBatchView === "participants" && (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Summary label="Participants" value={String(participants.length)} />
            <Summary
              label="Participants with logins"
              value={String(activeParticipants.length)}
            />
            <Summary
              label="Total successful logins"
              value={String(totalLogins)}
            />
            <Summary
              label="Average login time"
              value={averageLoginTime}
            />
          </section>
        )}
        <div className="flex gap-1 border-b border-neutral-200">
          <button
            type="button"
            onClick={() => setActiveBatchView("participants")}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${activeBatchView === "participants" ? "border-neutral-900 text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-900"}`}
          >
            Participants
          </button>
          <button
            type="button"
            onClick={() => setActiveBatchView("statistics")}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${activeBatchView === "statistics" ? "border-neutral-900 text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-900"}`}
          >
            Statistics
          </button>
        </div>
        {activeBatchView === "statistics" ? (
          <StatisticsOverview
            groups={selectedBatch.groups}
            participants={participants}
            totalLogins={totalLogins}
            averageLoginTime={getAverageLoginTimeHours(participants)}
            averagePeakLoginTime={getAveragePeakLoginTime(participants)}
            peakLoginDay={peakLoginDay}
            averageLogins={getAverageLoginCount(participants)}
            modeLoginCount={modeLoginCount}
            activeParticipant={mostActiveParticipant}
            leastActiveParticipants={leastActiveParticipants}
            hasLinkedScoreBatch={Boolean(linkedScoreBatch)}
            inactiveCount={participants.length - activeParticipants.length}
          />
        ) : <div className="space-y-5">
          {selectedBatch.groups.map((group) => (
            <section
              key={group.id}
              className="overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">
                    {group.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {group.participants.length} generated-group participants
                  </p>
                </div>
                <Users className="h-4 w-4 text-rose-600" />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="bg-neutral-50 text-neutral-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Participant</th>
                      <th className="px-5 py-3 font-semibold">Email</th>
                      <th className="px-5 py-3 font-semibold">Total logins</th>
                      <th className="px-5 py-3 font-semibold">
                        Common login time
                      </th>
                      <th className="px-5 py-3 font-semibold">
                        Average login time
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {group.participants.map((participant) => (
                      <tr key={participant.recordId}>
                        <td className="px-5 py-3 font-medium text-neutral-900">
                          {participant.name}
                        </td>
                        <td className="px-5 py-3 text-neutral-700">
                          {participant.email || "Not available"}
                        </td>
                        <td className="px-5 py-3 text-neutral-700">
                          {participant.totalLoginCount}
                        </td>
                        <td className="px-5 py-3 text-neutral-700">
                          {participant.mostCommonLoginHour}
                        </td>
                        <td className="px-5 py-3 text-neutral-700">
                          {participant.averageLoginTime}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>}
        <ConfirmDialog
          isOpen={showDelete}
          onClose={() => setShowDelete(false)}
          onConfirm={handleDeleteBatch}
          title="Delete statistics batch?"
          description="This removes the derived statistics. The source contacts and uploaded source file are not affected."
          confirmLabel="Delete batch"
        />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            PRISM Workspace
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">
            Statistics
          </h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">
            Turn Moodle login logs into focused statistics for participants in
            generated Contact Database groups.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => setShowAddBatch(true)}
        >
          Add statistics batch
        </Button>
      </header>
      <Modal
        isOpen={showAddBatch}
        onClose={resetAddForm}
        title="Add statistics batch"
        description="Select generated groups, then upload a Moodle CSV log or an Excel summary."
        maxWidth="lg"
      >
        <div className="space-y-5">
          <label className="block text-xs font-medium text-neutral-700">
            Contact Database batch
            <select
              value={sourceBatchId}
              onChange={(event) => {
                setSourceBatchId(event.target.value);
                setUploadedFileName("");
                setParsedStatistics(null);
              }}
              className="mt-1 h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-xs"
            >
              <option value="">Choose a batch</option>
              {availableContactBatches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.name} ({batch.groups?.length || 0} groups)
                </option>
              ))}
              {availableContactBatches.length === 0 && (
                <option value="" disabled>
                  No eligible generated-group batches available
                </option>
              )}
            </select>
          </label>
          {selectedSourceBatch && (
            <div>
              <p className="mb-2 text-xs font-medium text-neutral-700">
                Activity data
              </p>
              <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-5 text-center hover:border-rose-400 hover:bg-rose-50/40">
                <Upload className="h-6 w-6 text-neutral-400" />
                <span className="mt-3 text-xs font-semibold text-neutral-800">
                  Upload Excel or CSV
                </span>
                <span className="mt-1 text-[11px] text-neutral-500">
                  .xlsx, .xls, or .csv · processed locally in your browser
                </span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleFile(file);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          )}
          {isParsing && (
            <div className="rounded-md bg-neutral-50 p-4 text-xs text-neutral-600">
              Processing {uploadedFileName}. Large CSV files may take a moment.
            </div>
          )}
          {parsedStatistics && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-3">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 text-emerald-700" />
                <div>
                  <p className="text-xs font-semibold text-emerald-900">
                    {uploadedFileName}
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-emerald-800">
                    Matched {parsedStatistics.matchedCount} participants from{" "}
                    {parsedStatistics.sourceRowCount.toLocaleString()} source
                    rows. {parsedStatistics.unmatchedCount} file names were not
                    matched. Raw rows will be discarded after these statistics
                    are created.
                  </p>
                </div>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={resetAddForm}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleCreateBatch()}
              disabled={!parsedStatistics?.matchedCount || isParsing}
            >
              Create statistics batch
            </Button>
          </div>
        </div>
      </Modal>
      {(() => {
        const yearMap = new Map<number, StatisticsBatch[]>();
        statisticsBatches.forEach((batch) => {
          const y = getBatchYear(batch);
          yearMap.set(y, [...(yearMap.get(y) || []), batch]);
        });
        const yearSummaries: YearFolderSummary[] = Array.from(yearMap.entries()).map(([year, items]) => {
          const yearParticipants = items.reduce(
            (sum, item) => sum + item.groups.reduce((gSum, g) => gSum + g.participants.length, 0),
            0,
          );
          return {
            year,
            count: items.length,
            detailText: `${yearParticipants.toLocaleString()} participants`,
            latestUpdatedAt: items.reduce<string | undefined>((latest, item) => (
              !latest || item.updatedAt > latest ? item.updatedAt : latest
            ), undefined),
          };
        });
        const visibleStatisticsBatches = selectedYear !== null
          ? statisticsBatches.filter((batch) => getBatchYear(batch) === selectedYear)
          : [];
        return (
          <YearFolderView
            storageKey="dms_prism_statistics_year_folders"
            sectionTitle="Statistics folders by year"
            sectionDescription="Select a year folder to inspect login statistics batches."
            itemLabelSingular="statistics batch"
            itemLabelPlural="statistics batches"
            summaries={yearSummaries}
            selectedYear={selectedYear}
            onSelectYear={setSelectedYear}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {visibleStatisticsBatches.map((batch) => {
                const participantCount = batch.groups.reduce(
                  (total, group) => total + group.participants.length,
                  0,
                );
                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => setSelectedBatchId(batch.id)}
                    className="paper-sheet group flex min-h-44 flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer"
                  >
                    <div className="flex items-start justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors">
                        <BarChart3 className="h-4 w-4" />
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
                    </div>
                    <h2 className="mt-6 text-sm font-semibold text-[#161614]">
                      {batch.name}
                    </h2>
                    <p className="mt-1 text-xs text-[#57554F] tabular-nums">
                      {batch.groups.length} groups · {participantCount} participants
                    </p>
                    <div className="mt-auto flex items-center justify-between border-t border-[#F0EFEA] pt-3.5 text-[11px] text-[#85827A] tabular-nums">
                      <span>{getBatchYear(batch)}</span>
                      <span>Updated {formatDate(batch.updatedAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
            {visibleStatisticsBatches.length === 0 && (
              <div className="rounded-lg border border-dashed border-[#D2CFC8] bg-white px-5 py-14 text-center">
                <Database className="mx-auto h-7 w-7 text-[#CFCBC3]" />
                <p className="mt-3 text-xs text-[#57554F]">
                  {isLoading
                    ? "Loading statistics batches..."
                    : `No statistics batches in ${selectedYear} yet. Select a generated-group batch and upload activity data.`}
                </p>
              </div>
            )}
          </YearFolderView>
        );
      })()}
    </div>
  );
};

const Summary: React.FC<{ label: string; value: string; className?: string }> = ({
  label,
  value,
  className = "",
}) => (
  <div className={`rounded-lg border border-neutral-200 bg-white p-4 shadow-xs ${className}`}>
    <p className="text-xs text-neutral-500">{label}</p>
    <p className="mt-2 text-xl font-bold text-neutral-900">{value}</p>
  </div>
);

interface StatisticsOverviewProps {
  groups: GroupStatistics[];
  participants: ParticipantStatistics[];
  totalLogins: number;
  averageLoginTime: string;
  averagePeakLoginTime: string;
  peakLoginDay: string;
  averageLogins: string;
  modeLoginCount: string;
  activeParticipant?: ParticipantStatistics;
  leastActiveParticipants: Array<
    ParticipantStatistics & {
      groupName: string;
      quizProgress: { completed: number; total: number };
    }
  >;
  hasLinkedScoreBatch: boolean;
  inactiveCount: number;
}

const StatisticsOverview: React.FC<StatisticsOverviewProps> = ({
  groups,
  participants,
  totalLogins,
  averageLoginTime,
  averagePeakLoginTime,
  peakLoginDay,
  averageLogins,
  modeLoginCount,
  activeParticipant,
  leastActiveParticipants,
  hasLinkedScoreBatch,
  inactiveCount,
}) => {
  const [showLeastActiveUsers, setShowLeastActiveUsers] = useState(false);
  const [showInactiveUsers, setShowInactiveUsers] = useState(false);
  const periodTotals = participants.reduce(
    (result: Record<LoginPeriod, number>, participant: ParticipantStatistics) => {
      const period = getCommonLoginPeriod(participant.mostCommonLoginHour);
      if (period) result[period] += 1;
      return result;
    },
    emptyPeriodCounts(),
  );
  const groupTotals = groups.map((group) => ({
    id: group.id,
    name: group.name,
    participantCount: group.participants.length,
    totalLogins: group.participants.reduce(
      (total, participant) => total + participant.totalLoginCount,
      0,
    ),
  }));
  const hasData = participants.length > 0;
  const participantLabel = (participant?: ParticipantStatistics) =>
    participant ? `${participant.name} (${participant.totalLoginCount})` : "Not available";
  const inactiveParticipants = participants
    .filter((participant) => participant.totalLoginCount === 0)
    .map((participant) => ({
      ...participant,
      groupName:
        groups.find((group) =>
          group.participants.some((item) => item.recordId === participant.recordId),
        )?.name || "Not available",
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
  return (
    <div className="space-y-5">
      {!hasData ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-white px-5 py-14 text-center">
          <BarChart3 className="mx-auto h-7 w-7 text-neutral-300" />
          <p className="mt-3 text-sm font-semibold text-neutral-800">No login statistics available</p>
          <p className="mt-1 text-xs text-neutral-500">Upload a CSV or Excel summary to calculate this dashboard.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Summary label="Total users" value={String(participants.length)} />
            <Summary label="Total logins" value={totalLogins.toLocaleString()} />
            <Summary label="Ave. login time" value={averageLoginTime} />
            <Summary label="Ave. peak login time" value={averagePeakLoginTime} />
            <Summary label="Peak login day" value={peakLoginDay} className="xl:col-span-2" />
            <Summary label="Average total logins" value={averageLogins} />
            <Summary label="Mode login count" value={modeLoginCount} />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="rounded-lg border border-neutral-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Clock3 className="h-4 w-4 text-rose-600" />
                <h2 className="text-sm font-semibold text-neutral-900">Login period</h2>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Participants grouped by their common login time.</p>
              <div className="mt-5 divide-y divide-neutral-100">
                {LOGIN_PERIODS.map((period) => {
                  const Icon = LOGIN_PERIOD_ICONS[period];
                  const userCount = periodTotals[period];
                  const percentage = participants.length
                    ? Math.round((userCount / participants.length) * 100)
                    : 0;
                  return (
                    <div key={period} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 py-3 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-rose-50 text-rose-700">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-neutral-800">{period}</p>
                          <p className="mt-0.5 text-[11px] text-neutral-400">
                            {period === "Early Morning" ? "12 AM-6 AM" : period === "Morning" ? "7 AM-11 AM" : period === "Afternoon" ? "12 PM-5 PM" : period === "Evening" ? "6 PM-9 PM" : "10 PM-11 PM"}
                          </p>
                        </div>
                      </div>
                      <span className="whitespace-nowrap text-xs font-semibold text-neutral-800">{userCount.toLocaleString()} users</span>
                      <span className="min-w-12 text-right text-xs font-bold text-rose-700">{percentage}%</span>
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="rounded-lg border border-neutral-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <UserRoundCheck className="h-4 w-4 text-emerald-700" />
                <h2 className="text-sm font-semibold text-neutral-900">User activity</h2>
              </div>
              <div className="mt-4 space-y-2.5 text-xs">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
                        <UserRoundCheck className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-emerald-900">Most active user</p>
                        <p className="mt-1 truncate font-medium text-neutral-900">{activeParticipant?.name || "Not available"}</p>
                      </div>
                    </div>
                    <span className="whitespace-nowrap text-sm font-bold text-emerald-800">
                      {activeParticipant ? activeParticipant.totalLoginCount.toLocaleString() : "-"}
                    </span>
                  </div>
                  <p className="mt-2 pl-11 text-[11px] text-emerald-800">Successful logins recorded</p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                        <BarChart3 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-amber-900">Incomplete quiz completers</p>
                        <p className="mt-1 text-[11px] text-neutral-600">Below the mode of {modeLoginCount} logins</p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-amber-800">{hasLinkedScoreBatch ? leastActiveParticipants.length : "-"}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3 pl-11">
                    <span className="text-[11px] text-amber-800">Users needing follow-up</span>
                    <button
                      type="button"
                      onClick={() => setShowLeastActiveUsers(true)}
                      className="font-semibold text-amber-800 hover:text-amber-950 disabled:cursor-not-allowed disabled:text-neutral-300"
                      disabled={!hasLinkedScoreBatch}
                    >
                      See more
                    </button>
                  </div>
                </div>
                <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-neutral-200 text-neutral-600">
                        <UserRoundX className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-neutral-800">Inactive users</p>
                        <p className="mt-1 text-[11px] text-neutral-500">No recorded logins</p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-neutral-800">{inactiveCount}</span>
                  </div>
                  <div className="mt-2 flex justify-end pl-11">
                    <button type="button" onClick={() => setShowInactiveUsers(true)} className="font-semibold text-neutral-600 hover:text-neutral-900">See more</button>
                  </div>
                </div>
              </div>
            </section>
          </div>
          <section className="overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">Total logins by group</h2>
                <p className="mt-0.5 text-xs text-neutral-500">Totals from groups in this statistics batch only.</p>
              </div>
              <BarChart3 className="h-4 w-4 text-rose-600" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="bg-neutral-50 text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Group</th>
                    <th className="px-5 py-3 text-right font-semibold">Users</th>
                    <th className="px-5 py-3 text-right font-semibold">Total logins</th>
                    <th className="px-5 py-3 text-right font-semibold">Percentage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {groupTotals.map((group) => (
                    <tr key={group.id}>
                      <td className="px-5 py-3 font-medium text-neutral-900">{group.name}</td>
                      <td className="px-5 py-3 text-right text-neutral-700">{group.participantCount}</td>
                      <td className="px-5 py-3 text-right font-semibold text-neutral-900">{group.totalLogins.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right font-semibold text-rose-700">{totalLogins ? `${Math.round((group.totalLogins / totalLogins) * 100)}%` : "0%"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-neutral-200 bg-neutral-50">
                  <tr>
                    <td className="px-5 py-3 font-semibold text-neutral-900">Batch total</td>
                    <td className="px-5 py-3 text-right font-semibold text-neutral-900">{participants.length}</td>
                    <td className="px-5 py-3 text-right font-semibold text-neutral-900">{totalLogins.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right font-semibold text-neutral-900">{totalLogins ? "100%" : "0%"}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
          <Modal
            isOpen={showLeastActiveUsers}
            onClose={() => setShowLeastActiveUsers(false)}
            title="Least active users"
            description={`Incomplete participants with fewer than ${modeLoginCount} logins, matched to the Scores batch by email.`}
            maxWidth="3xl"
          >
            {leastActiveParticipants.length ? (
              <div className="max-h-[60vh] overflow-auto rounded-lg border border-neutral-200">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="sticky top-0 bg-neutral-50 text-neutral-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Participant</th>
                      <th className="px-4 py-3 font-semibold">Group</th>
                      <th className="px-4 py-3 text-right font-semibold">Total logins</th>
                      <th className="px-4 py-3 font-semibold">Quiz status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {leastActiveParticipants.map((participant) => {
                      const isComplete =
                        participant.quizProgress.completed === participant.quizProgress.total;
                      const hasStarted = participant.quizProgress.completed > 0;
                      return (
                      <tr key={participant.recordId}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-neutral-900">{participant.name}</p>
                          <p className="mt-0.5 text-[11px] text-neutral-500">{participant.email || "Not available"}</p>
                        </td>
                        <td className="px-4 py-3 text-neutral-700">{participant.groupName}</td>
                        <td className="px-4 py-3 text-right font-semibold text-neutral-900">{participant.totalLoginCount}</td>
                        <td className={`px-4 py-3 font-medium ${isComplete ? "text-emerald-700" : hasStarted ? "text-amber-700" : "text-neutral-500"}`}>
                          {isComplete
                            ? `Completed (${participant.quizProgress.completed}/${participant.quizProgress.total})`
                            : hasStarted
                              ? `In progress (${participant.quizProgress.completed}/${participant.quizProgress.total})`
                              : `Not started (0/${participant.quizProgress.total})`}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-10 text-center">
                <p className="text-sm font-semibold text-neutral-800">No participants found</p>
                <p className="mt-1 text-xs text-neutral-500">No participant has a login count below the current mode.</p>
              </div>
            )}
          </Modal>
          <Modal
            isOpen={showInactiveUsers}
            onClose={() => setShowInactiveUsers(false)}
            title="Inactive users"
            description="Participants in this statistics batch with no recorded logins."
            maxWidth="2xl"
          >
            {inactiveParticipants.length ? (
              <div className="max-h-[60vh] overflow-auto rounded-lg border border-neutral-200">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="sticky top-0 bg-neutral-50 text-neutral-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Participant</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Group</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {inactiveParticipants.map((participant) => (
                      <tr key={participant.recordId}>
                        <td className="px-4 py-3 font-medium text-neutral-900">{participant.name}</td>
                        <td className="px-4 py-3 text-neutral-700">{participant.email || "Not available"}</td>
                        <td className="px-4 py-3 text-neutral-700">{participant.groupName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-10 text-center">
                <p className="text-sm font-semibold text-neutral-800">No inactive users</p>
                <p className="mt-1 text-xs text-neutral-500">Every participant in this batch has at least one recorded login.</p>
              </div>
            )}
          </Modal>
        </>
      )}
    </div>
  );
};
