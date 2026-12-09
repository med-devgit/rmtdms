import React, { useEffect, useRef, useState } from "react";
import * as XLSX from "@e965/xlsx";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CalendarClock,
  Download,
  Gauge,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "../components/common/Badge";
import { Button } from "../components/common/Button";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { DatePicker } from "../components/common/DatePicker";
import { YearFolderView, YearFolderSummary } from "../components/common/YearFolderView";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";
import { formatDateTime, getBatchSlugFromPath, getBatchTabFromPath, getBatchYear, migrateLegacyTimestamp, toUrlSlug, updateBatchPath } from "../lib/utils";
import { ContactBatch, ContactGroup, DataRecord } from "../types";

const ASSESSMENTS = {
  EB: ["Pre Test", "Mod 1", "Mod 2", "Post Test"],
  "Intro Course": [
    "Pre Test",
    "Mod 2",
    "Mod 3",
    "Mod 4",
    "Mod 5",
    "Mod 6",
    "Post Test",
  ],
} as const;
type ScoreTab = "Data" | "Averages" | "Most Improved" | "Completion Analysis" | "Deadlines" | keyof typeof ASSESSMENTS;
type CourseScoreTab = keyof typeof ASSESSMENTS;
type SyncTarget = CourseScoreTab | "Deadlines";
const SCORE_TABS: ScoreTab[] = ["Data", "EB", "Intro Course", "Averages", "Most Improved", "Completion Analysis", "Deadlines"];

interface ScoreBatch {
  id: string;
  name: string;
  description: string;
  sourceContactBatchId: string;
  scores: Record<string, Record<string, string>>;
  deadlines: Partial<Record<DeadlineGroupKey, DeadlineDefinition>>;
  completionDates: Record<string, Record<string, string>>;
  updatedAt: string;
  year?: number;
}

type DeadlineGroupKey = "eb-1-4" | "intro-1-3" | "intro-4-7";
interface DeadlineDefinition {
  deadline: string;
  extensionDeadline?: string;
}

const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

const getField = (record: DataRecord, aliases: string[]) => {
  const fields = Object.entries(record.customFields || {}).reduce<
    Record<string, string>
  >((result, [key, value]) => {
    result[normalize(key)] = value;
    return result;
  }, {});
  return (
    aliases
      .map(normalize)
      .map((alias) => fields[alias])
      .find((value) => value !== undefined && value !== "") || ""
  );
};

const getName = (record: DataRecord) =>
  getField(record, [
    "Name (Given Name/s, Middle Initial, Last Name)",
    "Name",
    "Full Name",
    "Contact Name",
    "Focal name (First Name, Middle Initial, Surname)",
  ]) ||
  Object.entries(record.customFields || {}).find(([key, value]) => {
    const normalizedKey = normalize(key);
    return normalizedKey.includes("name") && (normalizedKey.includes("given") || normalizedKey.includes("focal")) && String(value || '').trim();
  })?.[1]?.trim() ||
  (!/^imported record\s*\d*$/i.test(record.name?.trim() || '') ? record.name : '') ||
  "Unnamed person";
const getEmail = (record: DataRecord) => {
  const value = getField(record, ["Email Address", "Email"]) || record.email || "";
  return value.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i)?.[0] || "-";
};
const getGroupName = (groups: ContactGroup[], recordId: string) =>
  groups.find((group) => group.records.some((record) => record.id === recordId))
    ?.name || "-";

const parseScore = (value: string | undefined) => {
  const trimmedValue = value?.trim() || "";
  if (!trimmedValue) return null;
  const score = Number(trimmedValue);
  return Number.isFinite(score) ? score : null;
};

const formatScore = (score: number | null) =>
  score === null ? "-" : score.toFixed(1);

const calculateAverage = (
  scores: Array<number | null>,
  columnCount = scores.length,
) => {
  const total = scores.reduce(
    (sum, score) => (score !== null && score >= 0 ? sum + score : sum),
    0,
  );
  return columnCount ? total / columnCount : null;
};

const getDiagnosticGrowth = (
  scores: Record<string, string> | undefined,
  assessment: CourseScoreTab,
) => {
  const preScore = parseScore(scores?.[`${assessment}:Pre Test`]);
  const postScore = parseScore(scores?.[`${assessment}:Post Test`]);
  return (postScore ?? 0) - (preScore ?? 0);
};

const COURSE_TABS: CourseScoreTab[] = ["EB", "Intro Course"];
const QUIZ_LABELS: Record<CourseScoreTab, Record<string, string>> = {
  EB: {
    "Pre Test": "0.2 Pre-Diagnostic Assessment",
    "Mod 1": "1.6 Checking Your Understanding",
    "Mod 2": "2.5 Checking Your Understanding",
    "Post Test": "3.3 Post-Diagnostic Assessment",
  },
  "Intro Course": {
    "Pre Test": "1.4 Pre-Diagnostic Assessment",
    "Mod 2": "2.4 Checking Your Understanding",
    "Mod 3": "3.9 Checking Your Understanding",
    "Mod 4": "4.7 Checking Your Understanding",
    "Mod 5": "5.6 Checking Your Understanding",
    "Mod 6": "6.7 Checking Your Understanding",
    "Post Test": "7.2 Post-Diagnostic Assessment",
  },
};
const COURSE_SEARCH: Record<CourseScoreTab, string> = {
  EB: "executivebriefing",
  "Intro Course": "introductorycourseonria",
};
const DEADLINE_QUIZZES = COURSE_TABS.flatMap((assessment) =>
  ASSESSMENTS[assessment].map((column) => ({
    key: `${assessment}:${column}`,
    assessment,
    column,
    quizName: QUIZ_LABELS[assessment][column],
  })),
);
const DEADLINE_GROUPS: Array<{
  key: DeadlineGroupKey;
  label: string;
  assessment: CourseScoreTab;
  quizKeys: string[];
}> = [
  { key: "eb-1-4", label: "EB quizzes 1-4", assessment: "EB", quizKeys: DEADLINE_QUIZZES.filter(({ assessment }) => assessment === "EB").map(({ key }) => key) },
  { key: "intro-1-3", label: "Intro Course quizzes 1-3", assessment: "Intro Course", quizKeys: DEADLINE_QUIZZES.filter(({ assessment }) => assessment === "Intro Course").slice(0, 3).map(({ key }) => key) },
  { key: "intro-4-7", label: "Intro Course quizzes 4-7", assessment: "Intro Course", quizKeys: DEADLINE_QUIZZES.filter(({ assessment }) => assessment === "Intro Course").slice(3).map(({ key }) => key) },
];
const normalizeDeadlines = (value: unknown): Partial<Record<DeadlineGroupKey, DeadlineDefinition>> => {
  if (!value || typeof value !== "object") return {};
  return DEADLINE_GROUPS.reduce<Partial<Record<DeadlineGroupKey, DeadlineDefinition>>>((result, group) => {
    const definition = (value as Record<string, unknown>)[group.key];
    if (definition && typeof definition === "object" && typeof (definition as Record<string, unknown>).deadline === "string") {
      const deadline = String((definition as Record<string, unknown>).deadline);
      const extensionDeadline = typeof (definition as Record<string, unknown>).extensionDeadline === "string"
        ? String((definition as Record<string, unknown>).extensionDeadline)
        : undefined;
      result[group.key] = { deadline, ...(extensionDeadline ? { extensionDeadline } : {}) };
    }
    return result;
  }, {});
};
const getMoodleTimestamp = (value: unknown) => {
  const timestamp = Number(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  const date = new Date(timestamp > 10_000_000_000 ? timestamp : timestamp * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
};
const getCombinedAverage = (scores: Record<string, string> | undefined) =>
  calculateAverage(
    COURSE_TABS.flatMap((assessment) =>
      ASSESSMENTS[assessment].map((column) =>
        parseScore(scores?.[`${assessment}:${column}`]),
      ),
    ),
    COURSE_TABS.reduce((count, assessment) => count + ASSESSMENTS[assessment].length, 0),
  );

export const ScoresPage: React.FC = () => {
  const { showToast } = useToast();
  const [contactBatches, setContactBatches] = useState<ContactBatch[]>([]);
  const [scoreBatches, setScoreBatches] = useState<ScoreBatch[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedScoreBatchId, setSelectedScoreBatchId] = useState<
    string | null
  >(null);
  const [showAddBatch, setShowAddBatch] = useState(false);
  const [selectedContactBatchId, setSelectedContactBatchId] = useState("");
  const [activeTab, setActiveTab] = useState<ScoreTab>("Data");
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [currentSync, setCurrentSync] = useState<SyncTarget | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [showDeadlineForm, setShowDeadlineForm] = useState(false);
  const [editingDeadlineGroup, setEditingDeadlineGroup] = useState<DeadlineGroupKey | null>(null);
  const [deadlineGroup, setDeadlineGroup] = useState<DeadlineGroupKey | "">("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [hasExtensionDeadline, setHasExtensionDeadline] = useState(false);
  const [extensionDeadlineDate, setExtensionDeadlineDate] = useState("");
  const [syncError, setSyncError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [completionGroupFilter, setCompletionGroupFilter] = useState("all");
  const [completionPage, setCompletionPage] = useState(1);
  // Sequential syncs must build on each other's results, not on a stale render snapshot.
  const scoreBatchesRef = useRef<ScoreBatch[]>([]);
  scoreBatchesRef.current = scoreBatches;
  const commitScoreBatch = async (updatedBatch: ScoreBatch) => {
    scoreBatchesRef.current = scoreBatchesRef.current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch);
    setScoreBatches((current) => current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch));
    await api.saveScoreBatch(updatedBatch);
  };

  useEffect(() => {
    api
      .getBatches()
      .then(setContactBatches)
      .catch(() => setContactBatches([]));
    api
      .getScoreBatches()
      .then((items) => {
        const savedBatches = items as ScoreBatch[];
        const migratedBatches = savedBatches.map((batch) => ({
          ...batch,
          deadlines: normalizeDeadlines(batch.deadlines),
          completionDates: batch.completionDates || {},
          updatedAt: migrateLegacyTimestamp(batch.updatedAt),
        }));
        setScoreBatches(migratedBatches);
        migratedBatches.forEach((batch, index) => {
          if (batch.updatedAt !== savedBatches[index].updatedAt) {
            void api.saveScoreBatch(batch);
          }
        });
      })
      .catch(() => setScoreBatches([]));
  }, []);

  useEffect(() => {
    const restoreBatchFromPath = () => {
      const slug = getBatchSlugFromPath("/prism/scores");
      const batch = slug ? scoreBatches.find((item) => toUrlSlug(item.name) === slug) : undefined;
      setSelectedScoreBatchId(batch?.id || null);
      if (batch) {
        const tabSlug = getBatchTabFromPath("/prism/scores");
        setActiveTab(SCORE_TABS.find((tab) => toUrlSlug(tab) === tabSlug) || "Data");
      }
    };
    restoreBatchFromPath();
    window.addEventListener("popstate", restoreBatchFromPath);
    return () => window.removeEventListener("popstate", restoreBatchFromPath);
  }, [scoreBatches]);

  useEffect(() => {
    setCompletionGroupFilter("all");
    setCompletionPage(1);
  }, [selectedScoreBatchId]);

  const openScoreBatch = (batch: ScoreBatch) => {
    setSelectedScoreBatchId(batch.id);
    setActiveTab("Data");
    updateBatchPath("/prism/scores", batch.name, "Data");
  };

  const closeScoreBatch = () => {
    setSelectedScoreBatchId(null);
    updateBatchPath("/prism/scores");
  };

  const selectedScoreBatch = scoreBatches.find(
    (batch) => batch.id === selectedScoreBatchId,
  );
  const linkedBatch = selectedScoreBatch
    ? contactBatches.find(
        (batch) => batch.id === selectedScoreBatch.sourceContactBatchId,
      )
    : undefined;
  const linkedScoreName = linkedBatch ? `${linkedBatch.name} Scores` : selectedScoreBatch?.name || "";
  const availableContactBatches = contactBatches.filter(
    (batch) => !scoreBatches.some((scoreBatch) => scoreBatch.sourceContactBatchId === batch.id),
  );
  useEffect(() => {
    if (!selectedScoreBatch || !linkedBatch || selectedScoreBatch.name === linkedScoreName) return;
    const updatedBatch = { ...selectedScoreBatch, name: linkedScoreName, updatedAt: new Date().toISOString() };
    updateBatchPath("/prism/scores", linkedScoreName, activeTab, true);
    setScoreBatches((current) => current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch));
    void api.saveScoreBatch(updatedBatch);
  }, [linkedBatch, linkedScoreName, selectedScoreBatch]);
  const groups = linkedBatch?.groups || [];
  const records = groups.flatMap((group) => group.records);
  const getCompletedParticipants = (
    assessment: ScoreTab,
    columns: readonly string[],
  ) =>
    records.filter((record) =>
      columns.every(
        (column) => {
          const score = parseScore(
            selectedScoreBatch?.scores[record.id]?.[`${assessment}:${column}`],
          );
          return score !== null && score >= 0;
        },
      ),
    ).length;
  const ebCompletedParticipants = getCompletedParticipants("EB", ASSESSMENTS.EB);
  const ebCompletionPercentage = records.length
    ? Math.round((ebCompletedParticipants / records.length) * 100)
    : 0;
  const introFirstCompletedParticipants = getCompletedParticipants(
    "Intro Course",
    ["Pre Test", "Mod 2", "Mod 3"],
  );
  const introFirstCompletionPercentage = records.length
    ? Math.round((introFirstCompletedParticipants / records.length) * 100)
    : 0;
  const introSecondCompletedParticipants = getCompletedParticipants(
    "Intro Course",
    ["Mod 4", "Mod 5", "Mod 6", "Post Test"],
  );
  const introSecondCompletionPercentage = records.length
    ? Math.round((introSecondCompletedParticipants / records.length) * 100)
    : 0;

  const handleCreateScoreBatch = async () => {
    const sourceBatch = contactBatches.find(
      (batch) => batch.id === selectedContactBatchId,
    );
    if (!sourceBatch || scoreBatches.some((batch) => batch.sourceContactBatchId === sourceBatch.id)) return;
    const targetYear = selectedYear ?? getBatchYear(sourceBatch);
    const batch: ScoreBatch = {
      id: `score-${Date.now()}`,
      name: `${sourceBatch.name} Scores`,
      description: `Scores from all generated groups in ${sourceBatch.name}`,
      sourceContactBatchId: sourceBatch.id,
      scores: {},
      deadlines: {},
      completionDates: {},
      updatedAt: new Date().toISOString(),
      year: targetYear,
    };
    setSelectedYear(targetYear);
    setScoreBatches((current) => [batch, ...current]);
    openScoreBatch(batch);
    setShowAddBatch(false);
    setSelectedContactBatchId("");
    await api.saveScoreBatch(batch).catch(() => undefined);
  };

  const updateScore = (recordId: string, column: string, value: string) => {
    if (!selectedScoreBatch || activeTab === "Data") return;
    setScoreBatches((current) =>
      current.map((batch) =>
        batch.id === selectedScoreBatch.id
          ? {
              ...batch,
              scores: {
                ...batch.scores,
                [recordId]: {
                  ...(batch.scores[recordId] || {}),
                  [`${activeTab}:${column}`]: value,
                },
              },
            }
          : batch,
      ),
    );
  };

  const handleSave = async () => {
    if (!selectedScoreBatch) return;
    const batchToSave = {
      ...selectedScoreBatch,
      updatedAt: new Date().toISOString(),
    };
    setIsSaving(true);
    try {
      await api.saveScoreBatch(batchToSave);
      setScoreBatches((current) => current.map((batch) => (
        batch.id === batchToSave.id ? batchToSave : batch
      )));
      showToast({
        type: "success",
        title: "Scores saved",
        message: "Your score updates were saved successfully.",
        duration: 2000,
      });
    } catch (error) {
      showToast({
        type: "error",
        title: "Scores not saved",
        message: error instanceof Error ? error.message : "Unable to save score updates.",
        duration: 3000,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportScores = async (assessment: CourseScoreTab) => {
    if (!selectedScoreBatch || !linkedBatch) return;
    setIsExporting(true);
    try {
      const columns = ASSESSMENTS[assessment];
      const headers = ["#", "Group", "Participant", "Email", ...columns.map((column) => `${column} Score`), "Total Score", "Completed Quizzes", "Completion %"];
      const participantRows = records.map((record, index) => {
        const group = groups.find((item) => item.records.some((groupRecord) => groupRecord.id === record.id));
        const entries = columns.map((column) => {
          const value = parseScore(selectedScoreBatch.scores[record.id]?.[`${assessment}:${column}`]);
          return value !== null && value >= 0 ? value : null;
        });
        const completedQuizzes = entries.filter((score) => score !== null).length;
        const excelRow = index + 4;
        const scoreCellReferences = columns.map((_, columnIndex) => `${XLSX.utils.encode_col(4 + columnIndex)}${excelRow}`);
        const completionPercentage = { t: "n" as const, f: `COUNT(${scoreCellReferences.join(",")})/${columns.length}`, v: completedQuizzes / columns.length };
        return {
          record,
          groupId: group?.id,
          values: [
            index + 1,
            group?.name || "-",
            getName(record),
            getEmail(record),
            ...entries,
            entries.reduce((total, score) => total + (score ?? 0), 0),
            completedQuizzes,
            completionPercentage,
          ],
          entries,
        };
      });

      const summaryHeaders = ["Group", "Participants", "Completed All Quizzes", "Completion %"];
      const summaryRows = groups.map((group, groupIndex) => {
        const groupRows = participantRows.filter((row) => row.groupId === group.id);
        const completed = groupRows.filter((row) => row.entries.every((score) => score !== null)).length;
        const groupIndexes = groupRows.map((row) => participantRows.indexOf(row));
        const completionColumn = XLSX.utils.encode_col(headers.length - 1);
        const firstParticipantRow = groupIndexes.length ? groupIndexes[0] + 4 : 0;
        const lastParticipantRow = groupIndexes.length ? groupIndexes[groupIndexes.length - 1] + 4 : 0;
        const completionCountFormula = groupIndexes.length
          ? `COUNTIF(Scores!$${completionColumn}$${firstParticipantRow}:$${completionColumn}$${lastParticipantRow},1)`
          : "0";
        const summaryExcelRow = groupIndex + 4;
        return [
          group.name,
          groupRows.length,
          { t: "n" as const, f: completionCountFormula, v: completed },
          { t: "n" as const, f: `IF(B${summaryExcelRow}=0,0,C${summaryExcelRow}/B${summaryExcelRow})`, v: groupRows.length ? completed / groupRows.length : 0 },
        ];
      });

      const generatedAt = new Date().toLocaleString();
      const scoresSheet = XLSX.utils.aoa_to_sheet([
        [`${assessment} Scores`],
        [`Batch: ${selectedScoreBatch.name}`, `Generated: ${generatedAt}`, `Participants: ${records.length}`],
        headers,
        ...participantRows.map((row) => row.values),
      ]);
      const summarySheet = XLSX.utils.aoa_to_sheet([
        [`${assessment} Group Summary`],
        [`Batch: ${selectedScoreBatch.name}`, `Generated: ${generatedAt}`],
        summaryHeaders,
        ...summaryRows,
      ]);
      const applySheetLayout = (sheet: XLSX.WorkSheet, lastColumn: number, filterLastRow: number, completionColumns: number[]) => {
        const endColumn = XLSX.utils.encode_col(lastColumn);
        sheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } }];
        sheet["!cols"] = Array.from({ length: lastColumn + 1 }, (_, column) => ({
          wch: column === 0 ? 7 : column === 1 ? 22 : column === 2 ? 28 : column === 3 ? 30 : 16,
        }));
        sheet["!autofilter"] = { ref: `A3:${endColumn}${filterLastRow}` };
        for (let column = 0; column <= lastColumn; column += 1) {
          const header = sheet[XLSX.utils.encode_cell({ r: 2, c: column })];
          if (header) header.s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "14532D" } }, alignment: { vertical: "center", wrapText: true } };
        }
        for (let column = 0; column <= lastColumn; column += 1) {
          const title = sheet[XLSX.utils.encode_cell({ r: 0, c: column })];
          if (title) title.s = { font: { bold: true, color: { rgb: "FFFFFF" }, sz: 16 }, fill: { fgColor: { rgb: "17211F" } }, alignment: { vertical: "center" } };
        }
        completionColumns.forEach((column) => {
          for (let row = 3; row < filterLastRow; row += 1) {
            const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
            if (cell) cell.z = "0.0%";
          }
        });
        sheet["!rows"] = [{ hpt: 28 }, { hpt: 22 }, { hpt: 30 }];
      };
      applySheetLayout(scoresSheet, headers.length - 1, participantRows.length + 3, [headers.length - 1]);
      applySheetLayout(summarySheet, summaryHeaders.length - 1, summaryRows.length + 3, [3]);

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, scoresSheet, "Scores");
      XLSX.utils.book_append_sheet(workbook, summarySheet, "Group Summary");
      const fileName = `${selectedScoreBatch.name}-${assessment}-scores`.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
      XLSX.writeFile(workbook, `${fileName || "prism-scores"}.xlsx`, { cellStyles: true });
      showToast({ type: "success", title: "Scores exported", message: `${assessment} scores and completion formulas were exported to Excel.`, duration: 2500 });
    } catch (error) {
      showToast({ type: "error", title: "Export failed", message: error instanceof Error ? error.message : "Unable to export scores.", duration: 3000 });
    } finally {
      setIsExporting(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedScoreBatch) return;
    await api.deleteScoreBatch(selectedScoreBatch.id).catch(() => undefined);
    setScoreBatches((current) =>
      current.filter((batch) => batch.id !== selectedScoreBatch.id),
    );
    setSelectedScoreBatchId(null);
    updateBatchPath("/prism/scores", undefined, undefined, true);
    setShowDelete(false);
  };

  const handleStartEditing = () => {
    if (!selectedScoreBatch) return;
    setEditName(selectedScoreBatch.name);
    setEditDescription(selectedScoreBatch.description);
    setIsEditingDetails(true);
  };

  const handleSaveDetails = async () => {
    if (!selectedScoreBatch) return;
    const updatedBatch = {
      ...selectedScoreBatch,
      name: linkedBatch ? linkedScoreName : editName.trim(),
      description: editDescription.trim(),
      updatedAt: new Date().toISOString(),
    };
    setScoreBatches((current) =>
      current.map((batch) =>
        batch.id === updatedBatch.id ? updatedBatch : batch,
      ),
    );
    await api.saveScoreBatch(updatedBatch).catch(() => undefined);
    setIsEditingDetails(false);
    showToast({
      type: "success",
      title: "Details saved",
      message: "The score batch details were updated.",
      duration: 2000,
    });
  };

  const handleSyncScores = async (assessmentToSync: CourseScoreTab): Promise<boolean> => {
    if (!selectedScoreBatch || !linkedBatch) return false;
    setCurrentSync(assessmentToSync);
    setSyncError("");
    setSyncMessage("");
    try {
      const courses = await api.getMoodleCourses();
      const courseSearch =
        assessmentToSync === "EB"
          ? "executivebriefing"
          : "introductorycourseonria";
      const course = courses.find((item) =>
        normalize(item.fullname).includes(courseSearch),
      );
      if (!course)
        throw new Error(
          `${assessmentToSync === "EB" ? "Executive Briefing" : "Introductory Course on RIA"} was not found in Moodle.`,
        );
      const grades = await api.getMoodleGrades(course.id);
      const itemNames: Record<string, string> =
        assessmentToSync === "EB"
          ? {
              "02prediagnosticassessment": "Pre Test",
              "16checkingyourunderstanding": "Mod 1",
              "25checkingyourunderstanding": "Mod 2",
              "33postdiagnosticassessment": "Post Test",
            }
          : {
              "14prediagnosticassessment": "Pre Test",
              "24checkingyourunderstanding": "Mod 2",
              "39checkingyourunderstanding": "Mod 3",
              "47checkingyourunderstanding": "Mod 4",
              "56checkingyourunderstanding": "Mod 5",
              "67checkingyourunderstanding": "Mod 6",
              "72postdiagnosticassessment": "Post Test",
            };
      const syncedScores: Record<string, Record<string, string>> = {};
      const matchedRecords = new Set<string>();
      let importedScores = 0;
      records.forEach((record) => {
        const email = getEmail(record).trim().toLowerCase();
        if (!email) return;
        grades
          .filter((grade) => grade.email.trim().toLowerCase() === email)
          .forEach((grade) => {
            const column = itemNames[normalize(grade.gradeItem)];
            if (column) {
              matchedRecords.add(record.id);
              importedScores += 1;
              syncedScores[record.id] = {
                ...(syncedScores[record.id] || {}),
                [`${assessmentToSync}:${column}`]: grade.grade,
              };
            }
          });
      });
      const latestBatch = scoreBatchesRef.current.find((batch) => batch.id === selectedScoreBatch.id) || selectedScoreBatch;
      const mergedScores = Object.entries(syncedScores).reduce<
        Record<string, Record<string, string>>
      >(
        (result, [recordId, values]) => {
          result[recordId] = {
            ...(latestBatch.scores[recordId] || {}),
            ...values,
          };
          return result;
        },
        { ...latestBatch.scores },
      );
      await commitScoreBatch({ ...latestBatch, scores: mergedScores, updatedAt: new Date().toISOString() });
      setSyncMessage(
        `${importedScores} ${assessmentToSync} scores loaded for ${matchedRecords.size} of ${records.length} contacts.`,
      );
      return true;
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : `Unable to sync ${assessmentToSync} scores.`;
      setSyncError(message);
      showToast({ type: "error", title: `${assessmentToSync} scores not synchronized`, message, duration: 5000 });
      return false;
    } finally {
      setCurrentSync(null);
    }
  };

  const handleSyncAll = async () => {
    if (!selectedScoreBatch || !linkedBatch || isSyncingAll) return;
    setIsSyncingAll(true);
    setSyncError("");
    setSyncMessage("");
    const results = [
      await handleSyncScores("EB"),
      await handleSyncScores("Intro Course"),
      await handleSyncDeadlineCompletion(),
    ];
    setCurrentSync(null);
    setIsSyncingAll(false);
    if (results.every(Boolean)) {
      setSyncMessage("Sync all completed for EB, Intro Course, and Deadlines.");
    } else {
      setSyncError("Sync all finished with one or more errors. Review the sync status and try again.");
    }
  };

  const closeDeadlineForm = () => {
    setShowDeadlineForm(false);
    setEditingDeadlineGroup(null);
    setDeadlineGroup("");
    setDeadlineDate("");
    setHasExtensionDeadline(false);
    setExtensionDeadlineDate("");
  };

  const openCreateDeadline = () => {
    const availableGroup = DEADLINE_GROUPS.find((group) => !selectedScoreBatch?.deadlines?.[group.key]);
    setEditingDeadlineGroup(null);
    setDeadlineGroup(availableGroup?.key || "");
    setDeadlineDate("");
    setHasExtensionDeadline(false);
    setExtensionDeadlineDate("");
    setShowDeadlineForm(true);
  };

  const openEditDeadline = (groupKey: DeadlineGroupKey) => {
    const definition = selectedScoreBatch?.deadlines?.[groupKey];
    if (!definition) return;
    setEditingDeadlineGroup(groupKey);
    setDeadlineGroup(groupKey);
    setDeadlineDate(definition.deadline);
    setHasExtensionDeadline(Boolean(definition.extensionDeadline));
    setExtensionDeadlineDate(definition.extensionDeadline || "");
    setShowDeadlineForm(true);
  };

  const handleSaveDeadline = async () => {
    if (!selectedScoreBatch || !deadlineGroup || !deadlineDate) return;
    if (hasExtensionDeadline && (!extensionDeadlineDate || extensionDeadlineDate <= deadlineDate)) {
      showToast({ type: "warning", title: "Check the extension date", message: "The extension deadline must be after the original deadline.", duration: 3000 });
      return;
    }
    const updatedBatch: ScoreBatch = {
      ...selectedScoreBatch,
      deadlines: {
        ...(selectedScoreBatch.deadlines || {}),
        [deadlineGroup]: {
          deadline: deadlineDate,
          ...(hasExtensionDeadline ? { extensionDeadline: extensionDeadlineDate } : {}),
        },
      },
      updatedAt: new Date().toISOString(),
    };
    setIsSaving(true);
    try {
      await api.saveScoreBatch(updatedBatch);
      setScoreBatches((current) => current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch));
      closeDeadlineForm();
      showToast({ type: "success", title: editingDeadlineGroup ? "Deadline updated" : "Deadline created", message: "The reporting deadline was saved.", duration: 2000 });
    } catch (error) {
      showToast({ type: "error", title: "Deadline not saved", message: error instanceof Error ? error.message : "Unable to save the deadline.", duration: 3000 });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDeadline = async (groupKey: DeadlineGroupKey) => {
    if (!selectedScoreBatch) return;
    const deadlines = { ...(selectedScoreBatch.deadlines || {}) };
    delete deadlines[groupKey];
    const updatedBatch = { ...selectedScoreBatch, deadlines, updatedAt: new Date().toISOString() };
    setIsSaving(true);
    try {
      await api.saveScoreBatch(updatedBatch);
      setScoreBatches((current) => current.map((batch) => batch.id === updatedBatch.id ? updatedBatch : batch));
      if (editingDeadlineGroup === groupKey) closeDeadlineForm();
      showToast({ type: "success", title: "Deadline removed", message: "The reporting deadline was removed.", duration: 2000 });
    } catch (error) {
      showToast({ type: "error", title: "Deadline not removed", message: error instanceof Error ? error.message : "Unable to remove the deadline.", duration: 3000 });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncDeadlineCompletion = async (): Promise<boolean> => {
    if (!selectedScoreBatch || !linkedBatch) return false;
    const configuredGroups = DEADLINE_GROUPS.filter(({ key }) => selectedScoreBatch.deadlines?.[key]);
    const configuredQuizKeys = new Set(configuredGroups.flatMap(({ quizKeys }) => quizKeys));
    const configuredQuizzes = DEADLINE_QUIZZES.filter(({ key }) => configuredQuizKeys.has(key));
    if (!configuredGroups.length) {
      showToast({ type: "warning", title: "Select a deadline", message: "Set at least one quiz deadline before synchronizing Moodle.", duration: 3000 });
      return false;
    }

    const contactsByEmail = new Map<string, DataRecord>(records.map((record) => [getEmail(record).trim().toLowerCase(), record]));
    const contactEmails: string[] = Array.from(contactsByEmail.keys()).filter((email) => email && email !== "-");
    if (!contactEmails.length) {
      showToast({ type: "error", title: "Moodle not synchronized", message: "No participant email addresses were found.", duration: 3000 });
      return false;
    }

    setCurrentSync("Deadlines");
    try {
      const courses = await api.getMoodleCourses();
      const completionDates = Object.entries(selectedScoreBatch.completionDates || {}).reduce<Record<string, Record<string, string>>>((result, [recordId, values]) => {
        result[recordId] = { ...(values as Record<string, string>) };
        return result;
      }, {});
      const gradesByAssessment = new Map<CourseScoreTab, Awaited<ReturnType<typeof api.getMoodleGrades>>>();
      let completedCount = 0;

      for (const quiz of configuredQuizzes) {
        Object.values(completionDates).forEach((values) => delete values[quiz.key]);
        const course = courses.find((item) => normalize(item.fullname).includes(COURSE_SEARCH[quiz.assessment]));
        if (!course) throw new Error(`${quiz.assessment} was not found in Moodle.`);
        let grades = gradesByAssessment.get(quiz.assessment);
        if (!grades) {
          grades = await api.getMoodleGrades(course.id);
          gradesByAssessment.set(quiz.assessment, grades);
        }
        const earliestCompletionByEmail = new Map<string, Date>();

        grades.forEach((grade) => {
          if (normalize(grade.gradeItem) !== normalize(quiz.quizName)) return;
          const completionDate = getMoodleTimestamp(grade.gradeDateSubmitted || grade.gradeDateGraded);
          const email = grade.email.trim().toLowerCase();
          if (!completionDate || !contactsByEmail.has(email)) return;
          const current = earliestCompletionByEmail.get(email);
          if (!current || completionDate < current) earliestCompletionByEmail.set(email, completionDate);
        });

        earliestCompletionByEmail.forEach((completionDate, email) => {
          const record = contactsByEmail.get(email);
          if (!record) return;
          completionDates[record.id] = { ...(completionDates[record.id] || {}), [quiz.key]: completionDate.toISOString() };
          completedCount += 1;
        });
      }

      const latestBatch = scoreBatchesRef.current.find((batch) => batch.id === selectedScoreBatch.id) || selectedScoreBatch;
      await commitScoreBatch({ ...latestBatch, completionDates, updatedAt: new Date().toISOString() });
      showToast({ type: "success", title: "Moodle completion synchronized", message: `${completedCount} completed participant-quiz records were loaded.`, duration: 3000 });
      return true;
    } catch (error) {
      showToast({ type: "error", title: "Moodle completion not synchronized", message: error instanceof Error ? error.message : "Unable to retrieve Moodle completion dates.", duration: 4000 });
      return false;
    } finally {
      setCurrentSync(null);
    }
  };

  const renderDeadlinePercentage = () => {
    const configuredStats = DEADLINE_GROUPS.flatMap((group) => {
      const definition = selectedScoreBatch?.deadlines?.[group.key];
      if (!definition) return [];
      const participantCompletionTimes = records.map((record) => {
        const quizCompletionTimes = group.quizKeys.map((quizKey) => selectedScoreBatch?.completionDates?.[record.id]?.[quizKey]).filter(Boolean).map((date) => new Date(date).getTime()).filter(Number.isFinite);
        return quizCompletionTimes.length === group.quizKeys.length ? Math.max(...quizCompletionTimes) : null;
      });
      const deadlineTime = new Date(`${definition.deadline}T23:59:59.999`).getTime();
      const extensionTime = definition.extensionDeadline ? new Date(`${definition.extensionDeadline}T23:59:59.999`).getTime() : null;
      const initialCompleted = participantCompletionTimes.filter((time) => time !== null && time <= deadlineTime).length;
      const extensionCompleted = extensionTime === null ? 0 : participantCompletionTimes.filter((time) => time !== null && time <= extensionTime).length;
      const fullyCompleted = participantCompletionTimes.filter((time) => time !== null).length;
      return [{
        ...group,
        ...definition,
        initialCompleted,
        extensionCompleted,
        addedByExtension: Math.max(0, extensionCompleted - initialCompleted),
        incomplete: records.length - fullyCompleted,
        initialPercentage: records.length ? Math.round((initialCompleted / records.length) * 100) : 0,
        extensionPercentage: records.length && extensionTime !== null ? Math.round((extensionCompleted / records.length) * 100) : 0,
      }];
    });
    const availableGroups = DEADLINE_GROUPS.filter((group) => !selectedScoreBatch?.deadlines?.[group.key]);

    return (
      <div className="space-y-5">
        <section className="border-b border-neutral-200 bg-white px-5 py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-neutral-500" />
                <h2 className="text-sm font-semibold text-neutral-900">Deadline completion groups</h2>
              </div>
              <p className="mt-1 text-xs text-neutral-500">A participant must finish every quiz in a group by 11:59 PM to count toward its percentage.</p>
            </div>
            <div className="flex items-center gap-2">
              {configuredStats.length > 0 && <Button variant="outline" size="sm" leftIcon={currentSync === "Deadlines" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} onClick={handleSyncDeadlineCompletion} disabled={Boolean(currentSync) || isSyncingAll || isSaving}>
                {currentSync === "Deadlines" ? "Syncing completion" : "Sync Moodle completion"}
              </Button>}
              {availableGroups.length > 0 && <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={openCreateDeadline} disabled={showDeadlineForm}>Create deadline</Button>}
            </div>
          </div>
        </section>
        {showDeadlineForm && <section className="border-b border-neutral-200 bg-white px-5 pb-5">
          <div className="grid gap-4 md:grid-cols-[minmax(220px,1fr)_minmax(180px,0.7fr)_minmax(180px,0.7fr)]">
            <label className="block text-xs font-medium text-neutral-700">Quiz group
              <select value={deadlineGroup} onChange={(event) => setDeadlineGroup(event.target.value as DeadlineGroupKey)} disabled={Boolean(editingDeadlineGroup)} className="mt-1.5 h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-xs focus:border-neutral-900 focus:outline-none">
                <option value="">Choose a quiz group</option>
                {DEADLINE_GROUPS.filter((group) => group.key === editingDeadlineGroup || !selectedScoreBatch?.deadlines?.[group.key]).map((group) => <option key={group.key} value={group.key}>{group.label}</option>)}
              </select>
            </label>
            <DatePicker label="Original deadline" value={deadlineDate} onChange={setDeadlineDate} />
            <div>
              <label className="flex h-5 items-center gap-2 text-xs font-medium text-neutral-700"><input type="checkbox" checked={hasExtensionDeadline} onChange={(event) => { setHasExtensionDeadline(event.target.checked); if (!event.target.checked) setExtensionDeadlineDate(""); }} className="h-3.5 w-3.5 accent-neutral-900" />Set extension deadline</label>
              {hasExtensionDeadline && <DatePicker value={extensionDeadlineDate} min={deadlineDate || undefined} onChange={setExtensionDeadlineDate} className="mt-1" />}
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={closeDeadlineForm}>Cancel</Button><Button variant="primary" size="sm" onClick={handleSaveDeadline} disabled={!deadlineGroup || !deadlineDate || (hasExtensionDeadline && !extensionDeadlineDate)} isLoading={isSaving}>{editingDeadlineGroup ? "Update deadline" : "Create deadline"}</Button></div>
        </section>}
        {configuredStats.length === 0 ? <div className="border border-dashed border-neutral-300 px-5 py-14 text-center">
          <CalendarClock className="mx-auto h-6 w-6 text-neutral-300" />
          <p className="mt-3 text-sm font-semibold text-neutral-900">No deadlines created</p>
          <p className="mt-1 text-xs text-neutral-500">Create a deadline for one of the three quiz groups to begin reporting completion.</p>
          {!showDeadlineForm && <Button variant="primary" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={openCreateDeadline} className="mt-4">Create deadline</Button>}
        </div> : <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400"><tr><th className="px-5 py-3 font-semibold">Quiz group</th><th className="px-5 py-3 font-semibold">Original deadline</th><th className="px-5 py-3 font-semibold">Original completion</th><th className="px-5 py-3 font-semibold">Original percentage</th><th className="px-5 py-3 font-semibold">Extension deadline</th><th className="px-5 py-3 font-semibold">Extension completion</th><th className="px-5 py-3 font-semibold">Extension percentage</th><th className="px-5 py-3 font-semibold">Actions</th></tr></thead>
            <tbody className="divide-y divide-neutral-100">{configuredStats.map((stat) => <tr key={stat.key}>
              <td className="px-5 py-3.5"><p className="font-medium text-neutral-900">{stat.label}</p><p className="mt-0.5 text-[11px] text-neutral-500">All {stat.quizKeys.length} quizzes required</p></td>
              <td className="px-5 py-3.5 text-neutral-700">{stat.deadline}</td>
              <td className="px-5 py-3.5 text-neutral-700">{stat.initialCompleted}/{records.length}</td>
              <td className="px-5 py-3.5"><Badge variant={stat.initialPercentage >= 80 ? "success" : "neutral"} size="sm">{stat.initialPercentage}%</Badge></td>
              <td className="px-5 py-3.5 text-neutral-700">{stat.extensionDeadline || "-"}</td>
              <td className="px-5 py-3.5 text-neutral-700">{stat.extensionDeadline ? <>{stat.extensionCompleted}/{records.length} <span className="text-emerald-700">(+{stat.addedByExtension})</span></> : "-"}</td>
              <td className="px-5 py-3.5">{stat.extensionDeadline ? <Badge variant={stat.extensionPercentage >= 80 ? "success" : "neutral"} size="sm">{stat.extensionPercentage}%</Badge> : "-"}</td>
              <td className="px-5 py-3.5"><div className="flex items-center gap-1"><Button variant="ghost" size="sm" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEditDeadline(stat.key)}>Edit</Button><Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => handleDeleteDeadline(stat.key)} disabled={isSaving}>Remove</Button></div></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
    );
  };

  const renderDataTable = () => (
    <div className="space-y-5">
      {groups.map((group) => (
        <section
          key={group.id}
          className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs"
        >
          <div className="border-b border-neutral-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-neutral-900">
              {group.name}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              {group.records.length} people
            </p>
          </div>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {group.records.map((record) => (
                  <tr key={record.id}>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {records.indexOf(record) + 1}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-neutral-900">
                      {getName(record)}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {getField(record, ["Sex", "Gender"]) || "-"}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {getField(record, [
                        "Office/Division (Please do not abbreviate)",
                        "Office",
                        "Division",
                      ]) || "-"}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {getField(record, [
                        "Designation (Please do not abbreviate)",
                        "Designation",
                        "Position",
                      ]) || "-"}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {getEmail(record)}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600">
                      {getField(record, [
                        "Mobile or Viber Number",
                        "Mobile Number",
                        "Mobile",
                        "Viber Number",
                      ]) || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {groups.length === 0 && (
        <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">
          No generated groups are available in this contact batch.
        </div>
      )}
    </div>
  );

  const renderAssessmentTablesLegacy = (columns: readonly string[]) => (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={handleStartEditing}
          disabled={isEditingDetails}
        >
          Edit details
        </Button>
        {(activeTab === "EB" || activeTab === "Intro Course") && (
          <Button
            variant="outline"
            size="sm"
            leftIcon={
              currentSync === activeTab ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )
            }
            onClick={() => handleSyncScores(activeTab)}
            disabled={Boolean(currentSync) || isSyncingAll}
          >
            {currentSync === activeTab ? "Syncing Moodle" : `Sync ${activeTab}`}
          </Button>
        )}
        {syncError && (
          <span className="text-xs text-rose-600">{syncError}</span>
        )}
      </div>
      {groups.map((group) => (
        <section
          key={group.id}
          className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs"
        >
          <div className="border-b border-neutral-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-neutral-900">
              {group.name}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              {group.records.length} people
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="sticky left-0 bg-neutral-50 px-5 py-3 font-semibold">
                    Name
                  </th>
                  {columns.map((column) => (
                    <th key={column} className="px-5 py-3 font-semibold">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {group.records.map((record) => (
                  <tr key={record.id}>
                    <td className="sticky left-0 bg-white px-5 py-3.5 font-medium text-neutral-900">
                      {getName(record)}
                    </td>
                    {columns.map((column) => (
                      <td key={column} className="px-5 py-2.5">
                        <input
                          value={
                            selectedScoreBatch?.scores[record.id]?.[
                              `${activeTab}:${column}`
                            ] || ""
                          }
                          onChange={(event) =>
                            updateScore(record.id, column, event.target.value)
                          }
                          placeholder="-"
                          className="h-8 w-24 rounded-md border border-neutral-200 px-2 text-xs focus:border-neutral-900 focus:outline-none"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {groups.length === 0 && (
        <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">
          No generated groups are available in this contact batch.
        </div>
      )}
    </div>
  );

  const renderAssessmentTables = (columns: readonly string[]) => (
    <div className="space-y-5">
      {(syncError || syncMessage) && (
        <div
          className={`text-right text-xs ${syncError ? "text-rose-600" : "text-emerald-700"}`}
        >
          {syncError || syncMessage}
        </div>
      )}
      {groups.map((group) => (
        <section
          key={group.id}
          className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs"
        >
          <div className="border-b border-neutral-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-neutral-900">
              {group.name}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              {group.records.length} people
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="sticky left-0 bg-neutral-50 px-5 py-3 font-semibold">
                    Name
                  </th>
                  {columns.map((column) => (
                    <th key={column} className="px-5 py-3 font-semibold">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {group.records.map((record) => (
                  <tr key={record.id}>
                    <td className="sticky left-0 bg-white px-5 py-3.5 font-medium text-neutral-900">
                      {getName(record)}
                    </td>
                    {columns.map((column) => (
                      <td key={column} className="px-5 py-3.5 text-neutral-700">
                        {selectedScoreBatch?.scores[record.id]?.[
                          `${activeTab}:${column}`
                        ] || "-"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {groups.length === 0 && (
        <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">
          No generated groups are available in this contact batch.
        </div>
      )}
    </div>
  );

  const renderAveragesTable = () => (
    <div className="space-y-5">
      <div className="text-xs text-neutral-500">
        Averages use scores greater than or equal to zero and divide by all EB and Intro Course assessment columns. Growth treats missing scores as zero.
      </div>
      {groups.map((group) => {
        const groupAverage = calculateAverage(
          group.records.map((groupRecord) =>
            getCombinedAverage(selectedScoreBatch?.scores[groupRecord.id]),
          ),
        );
        return (
          <section
            key={group.id}
            className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-neutral-900">{group.name}</h2>
                <p className="mt-0.5 text-xs text-neutral-500">{group.records.length} people</p>
              </div>
              <p className="text-xs font-semibold text-neutral-700">
                Group Average: {formatScore(groupAverage)}
              </p>
            </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="sticky left-0 bg-neutral-50 px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold">Individual Average</th>
                  <th className="px-5 py-3 font-semibold">EB Growth</th>
                  <th className="px-5 py-3 font-semibold">Intro Growth</th>
                  <th className="px-5 py-3 font-semibold">Total Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {group.records.map((record) => (
                  <tr key={record.id}>
                    <td className="sticky left-0 bg-white px-5 py-3.5 font-medium text-neutral-900">
                      {getName(record)}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-neutral-700">
                      {formatScore(getCombinedAverage(selectedScoreBatch?.scores[record.id]))}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-neutral-700">
                      {formatScore(getDiagnosticGrowth(selectedScoreBatch?.scores[record.id], "EB"))}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-neutral-700">
                      {formatScore(getDiagnosticGrowth(selectedScoreBatch?.scores[record.id], "Intro Course"))}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-neutral-700">
                      {formatScore(
                        getDiagnosticGrowth(selectedScoreBatch?.scores[record.id], "EB") +
                          getDiagnosticGrowth(selectedScoreBatch?.scores[record.id], "Intro Course"),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </section>
        );
      })}
      {groups.length === 0 && (
        <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">
          No generated groups are available in this contact batch.
        </div>
      )}
    </div>
  );

  const renderMostImprovedTable = () => {
    const groupSummaries = groups
      .map((group) => {
        const getGroupDiagnosticAverage = (
          assessment: CourseScoreTab,
          column: "Pre Test" | "Post Test",
        ) =>
          calculateAverage(
            group.records.map((record) =>
              parseScore(
                selectedScoreBatch?.scores[record.id]?.[
                  `${assessment}:${column}`
                ],
              ),
            ),
          );
        const ebPre = getGroupDiagnosticAverage("EB", "Pre Test");
        const ebPost = getGroupDiagnosticAverage("EB", "Post Test");
        const introPre = getGroupDiagnosticAverage("Intro Course", "Pre Test");
        const introPost = getGroupDiagnosticAverage("Intro Course", "Post Test");
        const ebGrowth = (ebPost ?? 0) - (ebPre ?? 0);
        const introGrowth = (introPost ?? 0) - (introPre ?? 0);
        return {
          group,
          ebPre,
          ebPost,
          ebGrowth,
          introPre,
          introPost,
          introGrowth,
          totalGrowth: ebGrowth + introGrowth,
        };
      })
      .sort((first, second) => second.totalGrowth - first.totalGrowth);

    return (
      <div className="space-y-5">
        <div className="text-xs text-neutral-500">
          Groups are ranked by Total Growth. Pre and Post are group averages; missing scores count as zero.
        </div>
        <section className="overflow-hidden rounded-lg border border-neutral-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Group</th>
                  <th className="px-5 py-3 font-semibold">Course</th>
                  <th className="px-5 py-3 font-semibold">Pre Average</th>
                  <th className="px-5 py-3 font-semibold">Post Average</th>
                  <th className="px-5 py-3 font-semibold">Growth</th>
                  <th className="px-5 py-3 font-semibold">Total Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {groupSummaries.map((summary) => (
                  <React.Fragment key={summary.group.id}>
                    <tr>
                      <td rowSpan={2} className="px-5 py-3.5 font-medium text-neutral-900">
                        {summary.group.name}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-neutral-700">EB</td>
                      <td className="px-5 py-3.5 text-neutral-700">{formatScore(summary.ebPre)}</td>
                      <td className="px-5 py-3.5 text-neutral-700">{formatScore(summary.ebPost)}</td>
                      <td className="px-5 py-3.5 font-medium text-neutral-700">{formatScore(summary.ebGrowth)}</td>
                      <td rowSpan={2} className="px-5 py-3.5 font-semibold text-neutral-900">
                        {formatScore(summary.totalGrowth)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3.5 font-medium text-neutral-700">Intro Course</td>
                      <td className="px-5 py-3.5 text-neutral-700">{formatScore(summary.introPre)}</td>
                      <td className="px-5 py-3.5 text-neutral-700">{formatScore(summary.introPost)}</td>
                      <td className="px-5 py-3.5 font-medium text-neutral-700">{formatScore(summary.introGrowth)}</td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {groups.length === 0 && (
          <div className="rounded-lg border border-dashed border-neutral-300 px-5 py-14 text-center text-xs text-neutral-500">
            No generated groups are available in this contact batch.
          </div>
        )}
      </div>
    );
  };

  const renderCompletionAnalysis = () => {
    const participantAnalysis = records.map((record) => {
      const missingByCourse = COURSE_TABS.map((assessment) => ({
        assessment,
        quizzes: ASSESSMENTS[assessment].filter((column) => {
          const score = parseScore(
              selectedScoreBatch?.scores[record.id]?.[
                `${assessment}:${column}`
              ],
            );
          return score === null || score < 0;
        }),
      })).filter((course) => course.quizzes.length > 0);
      const missingCount = missingByCourse.reduce(
        (count, course) => count + course.quizzes.length,
        0,
      );
      return { record, missingByCourse, missingCount };
    });
    const incompleteParticipants = participantAnalysis
      .filter((participant) => participant.missingCount > 0)
      .sort(
        (first, second) =>
          second.missingCount - first.missingCount ||
          getName(first.record).localeCompare(getName(second.record)),
      );
    const filteredIncompleteParticipants = incompleteParticipants.filter(
      (participant) =>
        completionGroupFilter === "all" ||
        groups.some(
          (group) =>
            group.id === completionGroupFilter &&
            group.records.some((record) => record.id === participant.record.id),
        ),
    );
    const totalRequiredQuizzes = filteredIncompleteParticipants.reduce(
      (count, participant) => count + participant.missingCount,
      0,
    );
    const filteredRecordCount = completionGroupFilter === "all"
      ? records.length
      : groups.find((group) => group.id === completionGroupFilter)?.records.length || 0;
    const completedParticipants = filteredRecordCount - filteredIncompleteParticipants.length;
    const completionPageCount = Math.max(
      1,
      Math.ceil(filteredIncompleteParticipants.length / 5),
    );
    const visibleCompletionPage = Math.min(completionPage, completionPageCount);
    const visibleIncompleteParticipants = filteredIncompleteParticipants.slice(
      (visibleCompletionPage - 1) * 5,
      visibleCompletionPage * 5,
    );

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="border-l-4 border-rose-500 bg-white px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Needs action</p>
            <p className="mt-1 text-2xl font-bold text-neutral-900">{incompleteParticipants.length}</p>
            <p className="text-xs text-neutral-500">participants with unfinished quizzes</p>
          </div>
          <div className="border-l-4 border-amber-500 bg-white px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Quizzes required</p>
            <p className="mt-1 text-2xl font-bold text-neutral-900">{totalRequiredQuizzes}</p>
            <p className="text-xs text-neutral-500">total remaining submissions</p>
          </div>
          <div className="border-l-4 border-emerald-500 bg-white px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Complete</p>
            <p className="mt-1 text-2xl font-bold text-neutral-900">{completedParticipants}</p>
            <p className="text-xs text-neutral-500">participants with all quizzes done</p>
          </div>
        </div>
        <section className="paper-sheet overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-[#E6E4DF] px-5 py-4">
            <BarChart3 className="h-4 w-4 text-[#0F6E66]" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-[#161614]">Completion analysis</h2>
              <p className="mt-0.5 text-xs text-[#57554F]">Participants are prioritized by the number of quizzes they still need to take.</p>
            </div>
            <label className="flex shrink-0 items-center gap-2 text-xs text-neutral-500">
              <span className="hidden sm:inline">Group</span>
              <select
                value={completionGroupFilter}
                onChange={(event) => {
                  setCompletionGroupFilter(event.target.value);
                  setCompletionPage(1);
                }}
                className="h-8 max-w-[180px] rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-700 focus:border-neutral-900 focus:outline-none"
              >
                <option value="all">All groups</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {filteredIncompleteParticipants.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-neutral-50 text-[10px] uppercase tracking-wider text-neutral-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Participant</th>
                    <th className="px-5 py-3 font-semibold">Group</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Quizzes to take</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {visibleIncompleteParticipants.map(({ record, missingByCourse, missingCount }) => (
                    <tr key={record.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-neutral-900">{getName(record)}</p>
                        <p className="mt-0.5 text-[11px] text-neutral-500">{getEmail(record)}</p>
                      </td>
                      <td className="px-5 py-3.5 text-neutral-700">{getGroupName(groups, record.id)}</td>
                      <td className="px-5 py-3.5">
                        <Badge variant={missingCount === 1 ? "warning" : "error"} size="sm">
                          {missingCount} {missingCount === 1 ? "quiz" : "quizzes"} remaining
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="space-y-2">
                          {missingByCourse.map(({ assessment, quizzes }) => (
                            <div key={assessment} className="flex items-start gap-2">
                              <span className="w-20 shrink-0 pt-0.5 font-semibold text-neutral-700">{assessment === "EB" ? "EB" : "Intro"}</span>
                              <div className="flex flex-wrap gap-1.5">
                                {quizzes.map((quiz) => (
                                  <span
                                    key={quiz}
                                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-transparent px-1.5 py-0.5 text-[11px] font-medium leading-tight text-neutral-700 select-text cursor-text"
                                    title="Select to copy"
                                  >
                                    {QUIZ_LABELS[assessment][quiz]}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
              {completionPageCount > 1 && (
                <div className="flex items-center justify-between border-t border-neutral-100 px-5 py-3 text-xs text-neutral-500">
                  <span>
                    Showing {(visibleCompletionPage - 1) * 5 + 1}-{Math.min(visibleCompletionPage * 5, filteredIncompleteParticipants.length)} of {filteredIncompleteParticipants.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCompletionPage((page) => Math.max(1, page - 1))}
                      disabled={visibleCompletionPage === 1}
                    >
                      Previous
                    </Button>
                    <span>Page {visibleCompletionPage} of {completionPageCount}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCompletionPage((page) => Math.min(completionPageCount, page + 1))}
                      disabled={visibleCompletionPage === completionPageCount}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="px-5 py-14 text-center">
              <p className="text-sm font-semibold text-emerald-700">All participants completed every quiz.</p>
              <p className="mt-1 text-xs text-neutral-500">No follow-up action is currently required.</p>
            </div>
          )}
        </section>
      </div>
    );
  };

  if (selectedScoreBatch) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={closeScoreBatch}
              className="mb-3 flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Scores
            </button>
            {isEditingDetails ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-neutral-900">{linkedScoreName}</p>
                <input
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  className="h-8 w-full rounded-md border border-neutral-200 px-3 text-xs text-neutral-600 focus:border-neutral-900 focus:outline-none"
                  placeholder="Optional description"
                />
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSaveDetails}
                    disabled={false}
                  >
                    Save changes
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsEditingDetails(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <Gauge className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-neutral-900">
                    {linkedScoreName}
                  </h1>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {selectedScoreBatch.description}
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon={currentSync ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleSyncAll}
              disabled={Boolean(currentSync) || isSyncingAll || isSaving || isEditingDetails}
            >
              {currentSync ? `Syncing ${currentSync}` : isSyncingAll ? "Syncing" : "Sync all"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Pencil className="h-3.5 w-3.5" />}
              onClick={handleStartEditing}
              disabled={isEditingDetails}
            >
              Edit details
            </Button>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setShowDelete(true)}
            >
              Delete batch
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200">
          <div className="flex gap-1">
            {SCORE_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveTab(tab);
                  updateBatchPath("/prism/scores", linkedScoreName, tab);
                }}
                className={`border-b-2 px-3 py-2 text-xs font-medium ${activeTab === tab ? "border-neutral-900 text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-900"}`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pb-1">
            {activeTab === "EB" && (
              <span className="mr-1 text-xs text-neutral-500">
                This batch EB completion (all 4): {ebCompletionPercentage}% ({ebCompletedParticipants}/{records.length} pax)
              </span>
            )}
            {activeTab === "Intro Course" && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                <span>
                  Intro 1 completion (3): {introFirstCompletionPercentage}% ({introFirstCompletedParticipants}/{records.length} pax)
                </span>
                <span>
                  Intro 2 completion (4): {introSecondCompletionPercentage}% ({introSecondCompletedParticipants}/{records.length} pax)
                </span>
              </div>
            )}
            {(activeTab === "EB" || activeTab === "Intro Course") && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => handleExportScores(activeTab)}
                  isLoading={isExporting}
                  disabled={Boolean(currentSync) || isSyncingAll}
                >
                  Export Excel
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={
                    currentSync === activeTab ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={() => handleSyncScores(activeTab)}
                  disabled={Boolean(currentSync) || isSyncingAll}
                >
                  {currentSync === activeTab ? "Syncing Moodle" : `Sync ${activeTab}`}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Save className="h-3.5 w-3.5" />}
                  onClick={handleSave}
                  isLoading={isSaving}
                >
                  Save scores
                </Button>
              </>
            )}
          </div>
        </div>
        {activeTab === "Data"
          ? renderDataTable()
          : activeTab === "Averages"
            ? renderAveragesTable()
            : activeTab === "Most Improved"
              ? renderMostImprovedTable()
              : activeTab === "Completion Analysis"
                ? renderCompletionAnalysis()
                : activeTab === "Deadlines"
                  ? renderDeadlinePercentage()
                  : renderAssessmentTables(ASSESSMENTS[activeTab])}
        <ConfirmDialog
          isOpen={showDelete}
          onClose={() => setShowDelete(false)}
          onConfirm={handleDelete}
          title="Delete score batch?"
          description="This removes the score batch and its assessment values from PostgreSQL."
          confirmLabel="Delete batch"
        />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <header className="border-b border-[#E6E4DF] pb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#85827A]">
            PRISM Workspace
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-[#161614] sm:text-[28px]">
            Scores
          </h1>
          <p className="mt-1.5 max-w-xl text-xs leading-5 text-[#57554F]">
            Create a score batch from all generated groups in a Contact Database
            batch.
          </p>
        </div>
        <div>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setShowAddBatch(true)}
          >
            Add score batch
          </Button>
        </div>
      </header>
      {showAddBatch && (
        <section className="paper-sheet p-5">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#161614]">
                Add score batch
              </h2>
              <p className="mt-1 text-xs text-[#57554F]">
                Choose a Contact Database batch. All its generated groups will
                be included automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddBatch(false)}
              aria-label="Close"
              className="rounded p-1 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <label className="mt-4 block max-w-md text-xs font-medium text-neutral-700">
            Contact Database batch
            <select
              value={selectedContactBatchId}
              onChange={(event) =>
                setSelectedContactBatchId(event.target.value)
              }
              className="mt-1 h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-xs"
            >
              <option value="">Choose a batch</option>
              {availableContactBatches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.name} ({batch.groups?.length || 0} groups)
                </option>
              ))}
              {availableContactBatches.length === 0 && <option value="" disabled>All contact batches already have scores</option>}
            </select>
          </label>
          <div className="mt-4 flex justify-end">
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateScoreBatch}
              disabled={!selectedContactBatchId}
            >
              Create score batch
            </Button>
          </div>
        </section>
      )}
      {(() => {
        const yearMap = new Map<number, ScoreBatch[]>();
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
            storageKey="dms_prism_scores_year_folders"
            sectionTitle="Score batch folders by year"
            sectionDescription="Select a year folder to inspect Data, EB, or Intro Course scores."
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
                  onClick={() => openScoreBatch(batch)}
                  className="paper-sheet group flex min-h-[180px] flex-col p-5 text-left transition-colors hover:border-[#161614] cursor-pointer"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#E6E4DF] bg-[#FAF9F6] text-[#161614] group-hover:bg-[#161614] group-hover:text-white group-hover:border-[#161614] transition-colors">
                      <Gauge className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#85827A] transition-transform group-hover:translate-x-0.5 group-hover:text-[#161614]" />
                  </div>
                  <h3 className="mt-6 text-sm font-semibold text-[#161614]">
                    {batch.name}
                  </h3>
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
                No score batches in {selectedYear} yet. Add one from a Contact Database batch.
              </div>
            )}
          </YearFolderView>
        );
      })()}
    </div>
  );
};
