import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BookOpen,
  Check,
  Cloud,
  Code2,
  Copy,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  ActiveSession,
  AppDataState,
  AppSettings,
  Question,
  QuestionPackageRule,
  StudentAttitudeAssessment,
  StudentRecord,
  StudentSubmission,
  SubjectConfig,
  UserRole,
} from "../types/cbt";
import { DEFAULT_APP_DATA } from "../data/defaultData";
import { generateRandomToken, validateImportedData } from "../utils/storage";
import {
  getQuestionClass,
  getSubjectClass,
  normalizeKelas,
  STANDARD_CLASSES,
} from "../utils/classAccess";
import {
  getTitleFontClass,
  normalizeTitleFontSize,
  TITLE_FONT_STEPS,
} from "../utils/titleTypography";
import { SchoolLogo } from "./SchoolLogo";
import { SubjectIcon } from "./SubjectIcon";
import { UserAvatar } from "./UserAvatar";
import { getSubjectTheme } from "../utils/subjectThemes";
import { inferStudentGender, normalizeStudentGender } from "../utils/avatar";
import { QuestionBankTab, QuestionBankTarget } from "./admin/QuestionBankTab";
import { SubmissionReviewTab } from "./admin/SubmissionReviewTab";
import { FirebaseSettingsTab } from "./admin/FirebaseSettingsTab";
import { RaportTab } from "./admin/RaportTab";
import {
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  sendSubmissionToSheetsWebhook,
  testSheetsWebhook,
} from "../utils/sheetsWebhook";
import {
  buildStandaloneHtmlContent,
  downloadStandaloneIndexHtml,
  triggerServerStandaloneDownload,
} from "../utils/standaloneExport";
import {
  deleteSubmissionInRealtimeDb,
  pushAllLocalDataToRealtimeDb,
  syncSettingsToRealtimeDb,
  syncStudentsToRealtimeDb,
  syncSubjectQuestionBankToRealtimeDb,
  syncSubjectsToRealtimeDb,
  updateSubmissionReviewInRealtimeDb,
  updateSubmissionSheetsStatusInRealtimeDb,
} from "../utils/firestoreSync";
import { isRemedialSubmission } from "../utils/remedial";
import { makeQuestionPackageKey } from "../utils/questionPackage";

interface AdminPanelProps {
  session: ActiveSession;
  data: AppDataState;
  theme: "light" | "dark";
  firebaseStatus: { state: "connected" | "offline" | "error"; detail: string };
  onFirebaseConfigChanged: () => void;
  onToggleTheme: () => void;
  onUpdateData: (updater: (prev: AppDataState) => AppDataState) => void;
  onResetAllData: () => void;
  onLogout: () => void;
}

type AdminTabId =
  | "ringkasan"
  | "ujian_token"
  | "bank_soal"
  | "data_siswa"
  | "koreksi_nilai"
  | "nilai_raport"
  | "identitas_backup";

type SettingsSubTabId = "identitas" | "teks" | "firebase" | "webhook" | "backup";

export function AdminPanel({
  session,
  data,
  theme,
  firebaseStatus,
  onFirebaseConfigChanged,
  onToggleTheme,
  onUpdateData,
  onResetAllData,
  onLogout,
}: AdminPanelProps) {
  const isAdmin = session.role === UserRole.ADMIN;
  const actorRole: "admin" | "guru" = isAdmin ? "admin" : "guru";
  const [activeTab, setActiveTab] = useState<AdminTabId>("ringkasan");
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTabId>("identitas");
  const [toastMsg, setToastMsg] = useState("");

  // Subject Filter & Modal State
  const [subjectClassFilter, setSubjectClassFilter] = useState<string>("SEMUA");
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [editingSubject, setEditingSubject] = useState<SubjectConfig | null>(null);

  // Student Modal / Bulk State
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentClassFilter, setStudentClassFilter] = useState<string>("SEMUA");
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");

  // Settings Form State
  const [settingsDraft, setSettingsDraft] = useState<AppSettings>(() => ({
    ...data.settings,
  }));
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookTestResult, setWebhookTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [showAppsScript, setShowAppsScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [copyingHtml, setCopyingHtml] = useState(false);
  const [includeSubInHtml, setIncludeSubInHtml] = useState(false);
  const [htmlExportStatus, setHtmlExportStatus] = useState<{
    ok: boolean;
    message: string;
    sizeKb?: number;
  } | null>(null);
  const [settingsSaveState, setSettingsSaveState] = useState<{
    status: "idle" | "saving" | "saved" | "saved_local";
    message: string;
    savedAt?: string;
  }>({ status: "idle", message: "" });
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg("");
      toastTimerRef.current = null;
    }, 4200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isAdmin && (activeTab === "ujian_token" || activeTab === "identitas_backup")) {
      setActiveTab("ringkasan");
    }
  }, [isAdmin, activeTab]);

  useEffect(() => {
    if (activeTab !== "identitas_backup") {
      setSettingsDraft({ ...data.settings });
      setSettingsSaveState({ status: "idle", message: "" });
    }
  }, [data.settings, activeTab]);

  const hasUnsavedSettings = useMemo(() => {
    try {
      return JSON.stringify(settingsDraft) !== JSON.stringify(data.settings);
    } catch {
      return false;
    }
  }, [settingsDraft, data.settings]);

  const pendingEssayCount = useMemo(
    () =>
      data.submissions.filter(
        (s) =>
          (s.perluTinjauanGuru || s.jenisAsesmen === "remidial") &&
          !s.sudahDitinjauGuru
      ).length,
    [data.submissions]
  );

  const filteredSubjects = useMemo(() => {
    return data.subjects.filter((s) => {
      if (subjectClassFilter === "SEMUA") return true;
      return getSubjectClass(s) === subjectClassFilter;
    });
  }, [data.subjects, subjectClassFilter]);

  // Subject & Token Handlers (Khusus Administrator)
  const handleManualTokenChange = (subjectId: string, token: string) => {
    if (!isAdmin) return;
    const clean = token.toUpperCase().replace(/\s+/g, "");
    const nextSubjects = data.subjects.map((s) =>
      s.id === subjectId ? { ...s, token: clean } : s
    );
    onUpdateData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === subjectId ? { ...s, token: clean } : s)),
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
  };

  const handleToggleSubjectActive = (subjectId: string) => {
    if (!isAdmin) return;
    const nextSubjects = data.subjects.map((s) =>
      s.id === subjectId ? { ...s, aktif: !s.aktif } : s
    );
    onUpdateData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) =>
        s.id === subjectId ? { ...s, aktif: !s.aktif } : s
      ),
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
  };

  const handleToggleStudentMenuAccess = (field: "aksesMenuRemidial" | "aksesMenuTugas") => {
    if (!isAdmin) return;
    const nextVal = !Boolean(data.settings[field]);
    const nextSettings: AppSettings = {
      ...data.settings,
      [field]: nextVal,
    };
    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        [field]: nextVal,
      },
    }));
    setSettingsDraft((prev) => ({
      ...prev,
      [field]: nextVal,
    }));
    void syncSettingsToRealtimeDb(nextSettings, "admin");
    const label = field === "aksesMenuRemidial" ? "Remidial" : "Tugas";
    showToast(
      nextVal
        ? `Akses ${label} siswa DIBUKA & disinkronkan.`
        : `Akses ${label} siswa DIKUNCI & disinkronkan.`
    );
  };

  const handleGenerateToken = (subjectId: string, kode: string) => {
    if (!isAdmin) return;
    const nextToken = generateRandomToken(kode);
    const nextSubjects = data.subjects.map((s) =>
      s.id === subjectId ? { ...s, token: nextToken } : s
    );
    onUpdateData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) =>
        s.id === subjectId ? { ...s, token: nextToken } : s
      ),
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
    showToast(`Token baru ${nextToken} dibuat & disinkronkan.`);
  };

  const handleCopyToken = async (subject: SubjectConfig) => {
    if (!isAdmin) return;
    try {
      await navigator.clipboard.writeText(subject.token);
      setCopiedTokenId(subject.id);
      window.setTimeout(() => {
        setCopiedTokenId((curr) => (curr === subject.id ? null : curr));
      }, 1800);
    } catch {
      showToast(`Token ${subject.nama}: ${subject.token}`);
    }
  };

  const handleGenerateAllTokens = () => {
    if (!isAdmin) return;
    const nextSubjects = data.subjects.map((s) => ({
      ...s,
      token: generateRandomToken(s.kode),
    }));
    onUpdateData((prev) => ({
      ...prev,
      subjects: nextSubjects,
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
    showToast("Seluruh token mata pelajaran diperbarui & disinkronkan.");
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingSubject || !editingSubject.nama.trim()) return;

    const cleanSubject: SubjectConfig = {
      ...editingSubject,
      id: editingSubject.id || `subj-${Date.now()}`,
      kode: editingSubject.kode.trim().toUpperCase() || "MAPEL",
      kelas: normalizeKelas(editingSubject.kelas),
      token:
        editingSubject.token.trim().toUpperCase() ||
        generateRandomToken(editingSubject.kode),
      durasiMenit: Math.max(5, Number(editingSubject.durasiMenit) || 45),
      kktp: Math.max(1, Math.min(100, Number(editingSubject.kktp) || 75)),
    };

    const exists = data.subjects.some((s) => s.id === cleanSubject.id);
    const nextSubjects = exists
      ? data.subjects.map((s) => (s.id === cleanSubject.id ? cleanSubject : s))
      : [...data.subjects, cleanSubject];

    onUpdateData((prev) => ({
      ...prev,
      subjects: prev.subjects.some((s) => s.id === cleanSubject.id)
        ? prev.subjects.map((s) => (s.id === cleanSubject.id ? cleanSubject : s))
        : [...prev.subjects, cleanSubject],
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
    setEditingSubject(null);
    showToast(`Mata pelajaran ${cleanSubject.nama} disimpan & disinkronkan.`);
  };

  const handleDeleteSubject = (subject: SubjectConfig) => {
    if (!isAdmin) return;
    const nextSubjects = data.subjects.filter((s) => s.id !== subject.id);
    onUpdateData((prev) => ({
      ...prev,
      subjects: prev.subjects.filter((s) => s.id !== subject.id),
    }));
    void syncSubjectsToRealtimeDb(nextSubjects, actorRole);
    showToast(`Mata pelajaran ${subject.nama} dihapus.`);
  };

  // Question Handlers (Ujian, Latihan Mandiri, & Remidial)
  const handleSaveQuestion = (q: Question, target: QuestionBankTarget) => {
    const normQ: Question = { ...q, kelas: normalizeKelas(q.kelas) };
    const existingOld =
      target === "ujian"
        ? data.questions.find((item) => item.id === normQ.id)
        : target === "latihan"
        ? data.practiceQuestions.find((item) => item.id === normQ.id)
        : data.remedialQuestions.find((item) => item.id === normQ.id);

    const nextQuestions =
      target === "ujian"
        ? data.questions.some((item) => item.id === normQ.id)
          ? data.questions.map((item) => (item.id === normQ.id ? normQ : item))
          : [...data.questions, normQ]
        : data.questions;
    const nextPractice =
      target === "latihan"
        ? data.practiceQuestions.some((item) => item.id === normQ.id)
          ? data.practiceQuestions.map((item) => (item.id === normQ.id ? normQ : item))
          : [...data.practiceQuestions, normQ]
        : data.practiceQuestions;
    const nextRemedial =
      target === "remidial"
        ? data.remedialQuestions.some((item) => item.id === normQ.id)
          ? data.remedialQuestions.map((item) => (item.id === normQ.id ? normQ : item))
          : [...data.remedialQuestions, normQ]
        : data.remedialQuestions;

    onUpdateData((prev) => ({
      ...prev,
      questions:
        target === "ujian"
          ? prev.questions.some((item) => item.id === normQ.id)
            ? prev.questions.map((item) => (item.id === normQ.id ? normQ : item))
            : [...prev.questions, normQ]
          : prev.questions,
      practiceQuestions:
        target === "latihan"
          ? prev.practiceQuestions.some((item) => item.id === normQ.id)
            ? prev.practiceQuestions.map((item) => (item.id === normQ.id ? normQ : item))
            : [...prev.practiceQuestions, normQ]
          : prev.practiceQuestions,
      remedialQuestions:
        target === "remidial"
          ? prev.remedialQuestions.some((item) => item.id === normQ.id)
            ? prev.remedialQuestions.map((item) => (item.id === normQ.id ? normQ : item))
            : [...prev.remedialQuestions, normQ]
          : prev.remedialQuestions,
    }));

    void syncSubjectQuestionBankToRealtimeDb(
      normQ.mataPelajaran,
      normQ.kelas || "Kelas V",
      nextQuestions,
      nextPractice,
      actorRole,
      nextRemedial
    );

    if (
      existingOld &&
      (existingOld.mataPelajaran !== normQ.mataPelajaran ||
        normalizeKelas(existingOld.kelas) !== normalizeKelas(normQ.kelas))
    ) {
      void syncSubjectQuestionBankToRealtimeDb(
        existingOld.mataPelajaran,
        normalizeKelas(existingOld.kelas),
        nextQuestions,
        nextPractice,
        actorRole,
        nextRemedial
      );
    }

    showToast(
      target === "latihan"
        ? "Butir soal tugas disimpan & disinkronkan."
        : target === "remidial"
        ? "Butir soal remidial disimpan & disinkronkan."
        : "Butir soal ujian disimpan ke Bank Soal & disinkronkan."
    );
  };

  const handleDeleteQuestion = (id: string, target: QuestionBankTarget) => {
    const existingQ =
      target === "ujian"
        ? data.questions.find((q) => q.id === id)
        : target === "latihan"
        ? data.practiceQuestions.find((q) => q.id === id)
        : data.remedialQuestions.find((q) => q.id === id);
    const nextQuestions =
      target === "ujian" ? data.questions.filter((q) => q.id !== id) : data.questions;
    const nextPractice =
      target === "latihan"
        ? data.practiceQuestions.filter((q) => q.id !== id)
        : data.practiceQuestions;
    const nextRemedial =
      target === "remidial"
        ? data.remedialQuestions.filter((q) => q.id !== id)
        : data.remedialQuestions;

    onUpdateData((prev) => ({
      ...prev,
      questions: target === "ujian" ? prev.questions.filter((q) => q.id !== id) : prev.questions,
      practiceQuestions:
        target === "latihan"
          ? prev.practiceQuestions.filter((q) => q.id !== id)
          : prev.practiceQuestions,
      remedialQuestions:
        target === "remidial"
          ? prev.remedialQuestions.filter((q) => q.id !== id)
          : prev.remedialQuestions,
    }));
    if (existingQ) {
      void syncSubjectQuestionBankToRealtimeDb(
        existingQ.mataPelajaran,
        normalizeKelas(existingQ.kelas),
        nextQuestions,
        nextPractice,
        actorRole,
        nextRemedial
      );
    }
    showToast("Butir soal dihapus & disinkronkan.");
  };

  const handleUpdateQuestionPackageRule = (
    mataPelajaran: string,
    kelas: string,
    mode: QuestionBankTarget,
    rule: QuestionPackageRule | null
  ) => {
    const key = makeQuestionPackageKey(mataPelajaran, kelas, mode);
    const currentMap = { ...(data.settings.pengaturanPaketSoal || {}) };
    if (rule) {
      currentMap[key] = rule;
    } else {
      delete currentMap[key];
    }
    const nextMap = Object.keys(currentMap).length > 0 ? currentMap : undefined;
    const nextSettings: AppSettings = {
      ...data.settings,
      pengaturanPaketSoal: nextMap,
    };

    onUpdateData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        pengaturanPaketSoal: nextMap,
      },
    }));
    setSettingsDraft((prev) => ({
      ...prev,
      pengaturanPaketSoal: nextMap,
    }));
    void syncSettingsToRealtimeDb(nextSettings, actorRole);
    showToast(
      rule
        ? `Aturan jumlah & bentuk soal ${mataPelajaran} disimpan & disinkronkan.`
        : `Aturan paket soal ${mataPelajaran} dikembalikan ke default.`
    );
  };

  // Student Handlers
  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const qNorm = q ? normalizeKelas(q).toLowerCase() : "";
    return data.students
      .filter((s) => {
        const stuKelas = normalizeKelas(s.kelas);
        if (studentClassFilter !== "SEMUA" && stuKelas !== studentClassFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.nama.toLowerCase().includes(q) ||
          stuKelas.toLowerCase().includes(q) ||
          (qNorm !== q && stuKelas.toLowerCase() === qNorm) ||
          String(s.noAbsen) === q
        );
      })
      .sort((a, b) => a.kelas.localeCompare(b.kelas) || a.noAbsen - b.noAbsen);
  }, [data.students, studentSearch, studentClassFilter]);

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !editingStudent.nama.trim() || !editingStudent.kelas.trim()) return;

    const cleanNama = editingStudent.nama.trim();
    const cleanStudent: StudentRecord = {
      id: editingStudent.id || `stu-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      nama: cleanNama,
      kelas: normalizeKelas(editingStudent.kelas),
      noAbsen: Math.max(1, Number(editingStudent.noAbsen) || 1),
      jenisKelamin: inferStudentGender(cleanNama, editingStudent.jenisKelamin),
      ...(editingStudent.penilaianSikap
        ? { penilaianSikap: editingStudent.penilaianSikap }
        : {}),
    };

    const exists = data.students.some((s) => s.id === cleanStudent.id);
    const nextStudents = exists
      ? data.students.map((s) => (s.id === cleanStudent.id ? cleanStudent : s))
      : [...data.students, cleanStudent];

    onUpdateData((prev) => ({
      ...prev,
      students: prev.students.some((s) => s.id === cleanStudent.id)
        ? prev.students.map((s) => (s.id === cleanStudent.id ? cleanStudent : s))
        : [...prev.students, cleanStudent],
    }));
    void syncStudentsToRealtimeDb(nextStudents, actorRole);
    setEditingStudent(null);
    showToast(`Data siswa ${cleanStudent.nama} disimpan & disinkronkan.`);
  };

  const handleUpdateStudentAttitude = (
    studentId: string,
    penilaianSikap: StudentAttitudeAssessment
  ) => {
    const hasEntries = Object.values(penilaianSikap).some(Boolean);
    const applyUpdate = (list: StudentRecord[]) =>
      list.map((st) => {
        if (st.id !== studentId) return st;
        if (!hasEntries) {
          const { penilaianSikap: _removed, ...rest } = st;
          return rest;
        }
        return { ...st, penilaianSikap };
      });

    const nextStudents = applyUpdate(data.students);
    onUpdateData((prev) => ({
      ...prev,
      students: applyUpdate(prev.students),
    }));
    void syncStudentsToRealtimeDb(nextStudents, actorRole);
  };

  const handleBulkImportStudents = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed: StudentRecord[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split(/[,;\t]/).map((p) => p.trim());
      if (parts.length >= 2 && parts[0] && parts[1]) {
        const parsedGender = normalizeStudentGender(parts[3]);
        parsed.push({
          id: `stu-bulk-${Date.now()}-${idx}`,
          nama: parts[0],
          kelas: normalizeKelas(parts[1]),
          noAbsen: Math.max(1, Number(parts[2]) || idx + 1),
          jenisKelamin: inferStudentGender(parts[0], parsedGender),
        });
      }
    });

    if (parsed.length === 0) {
      showToast("Tidak ada baris valid. Gunakan format: Nama, Kelas, NoAbsen, L/P");
      return;
    }

    const nextStudents = [...data.students, ...parsed];
    onUpdateData((prev) => ({
      ...prev,
      students: [...prev.students, ...parsed],
    }));
    void syncStudentsToRealtimeDb(nextStudents, actorRole);
    setBulkModalOpen(false);
    setBulkText("");
    showToast(`${parsed.length} data siswa ditambahkan & disinkronkan.`);
  };

  // Submission Review Handlers
  const handleUpdateSubmission = (updated: StudentSubmission) => {
    const withReviewer: StudentSubmission = {
      ...updated,
      reviewerRole: actorRole,
    };
    onUpdateData((prev) => ({
      ...prev,
      submissions: prev.submissions.map((s) => (s.id === withReviewer.id ? withReviewer : s)),
    }));
    void updateSubmissionReviewInRealtimeDb(withReviewer, actorRole).then((res) => {
      if (res.ok) {
        showToast(
          `Berhasil! Nilai koreksi ${withReviewer.namaSiswa} tersimpan & disahkan ke Firebase Realtime Database.`
        );
      } else {
        showToast(
          `Gagal sinkron ke Realtime Database (${res.error}). Nilai tersimpan lokal & masuk antrean offline.`
        );
      }
    });
  };

  const handleDeleteSubmission = (id: string) => {
    const targetSub = data.submissions.find((s) => s.id === id);
    const isRem = targetSub ? isRemedialSubmission(targetSub) : false;

    onUpdateData((prev) => ({
      ...prev,
      submissions: prev.submissions.filter((s) => s.id !== id),
    }));
    void deleteSubmissionInRealtimeDb(id).then((res) => {
      if (isRem && targetSub) {
        if (res.ok) {
          showToast(
            `Riwayat remidial ${targetSub.namaSiswa} (${targetSub.mataPelajaran}) dihapus. Nilai Final kembali ke nilai sebelum remidial.`
          );
        } else {
          showToast(
            `Riwayat remidial ${targetSub.namaSiswa} dihapus lokal (Nilai Final kembali ke nilai sebelum remidial), namun gagal hapus di Realtime Database: ${res.error}.`
          );
        }
      } else if (res.ok) {
        showToast("Data pengumpulan ujian dihapus dari Firebase Realtime Database.");
      } else {
        showToast(`Dihapus lokal (gagal hapus di Realtime Database: ${res.error}).`);
      }
    });
  };

  // Settings & Backup Handlers
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast("Ukuran logo maksimal 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const rawDataUrl = reader.result;
      if (rawDataUrl.length <= 320000 || file.type === "image/svg+xml") {
        setSettingsDraft((prev) => ({ ...prev, logoUrl: rawDataUrl }));
        return;
      }
      // Resize PNG/WebP besar secara otomatis sambil mempertahankan transparansi agar aman untuk Firestore (< 450 KB)
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const resizedPng = canvas.toDataURL("image/png");
          setSettingsDraft((prev) => ({ ...prev, logoUrl: resizedPng }));
        } else {
          setSettingsDraft((prev) => ({ ...prev, logoUrl: rawDataUrl }));
        }
      };
      img.onerror = () => {
        setSettingsDraft((prev) => ({ ...prev, logoUrl: rawDataUrl }));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settingsSaveState.status === "saving") return;

    setSettingsSaveState({
      status: "saving",
      message: "Menyimpan perubahan pengaturan...",
    });

    const cleanedWebhook = (settingsDraft.googleSheetsWebhookUrl || "").trim();
    const def = DEFAULT_APP_DATA.settings;
    const nextSettings: AppSettings = {
      ...settingsDraft,
      judulAplikasi: settingsDraft.judulAplikasi.trim() || def.judulAplikasi,
      ukuranFontJudul: normalizeTitleFontSize(settingsDraft.ukuranFontJudul),
      namaSekolah: settingsDraft.namaSekolah.trim() || def.namaSekolah,
      tahunAjaran: settingsDraft.tahunAjaran.trim() || def.tahunAjaran,
      passwordAdmin: settingsDraft.passwordAdmin.trim() || "admin123",
      passwordGuru: settingsDraft.passwordGuru.trim() || "guru123",
      googleSheetsWebhookUrl: cleanedWebhook,
      googleSheetsAutoSend: settingsDraft.googleSheetsAutoSend !== false,
      aksesMenuRemidial: Boolean(settingsDraft.aksesMenuRemidial),
      aksesMenuTugas: Boolean(settingsDraft.aksesMenuTugas),
      subjudulLogin: (settingsDraft.subjudulLogin || "").trim() || def.subjudulLogin,
      deskripsiLogin: (settingsDraft.deskripsiLogin || "").trim() || def.deskripsiLogin,
      judulKartuLogin: (settingsDraft.judulKartuLogin || "").trim() || def.judulKartuLogin,
      subjudulKartuLogin:
        (settingsDraft.subjudulKartuLogin || "").trim() || def.subjudulKartuLogin,
      teksFooterLogin: (settingsDraft.teksFooterLogin || "").trim() || def.teksFooterLogin,
      labelPortalSiswa: (settingsDraft.labelPortalSiswa || "").trim() || def.labelPortalSiswa,
      deskripsiPortalSiswa:
        (settingsDraft.deskripsiPortalSiswa || "").trim() || def.deskripsiPortalSiswa,
      judulDaftarUjian: (settingsDraft.judulDaftarUjian || "").trim() || def.judulDaftarUjian,
      judulRiwayatHasil:
        (settingsDraft.judulRiwayatHasil || "").trim() || def.judulRiwayatHasil,
      labelLatihanMandiri:
        (settingsDraft.labelLatihanMandiri || "").trim() || def.labelLatihanMandiri,
      judulLatihanMandiri:
        (settingsDraft.judulLatihanMandiri || "").trim() || def.judulLatihanMandiri,
      deskripsiLatihanMandiri:
        (settingsDraft.deskripsiLatihanMandiri || "").trim() || def.deskripsiLatihanMandiri,
      labelLaporanHasil:
        (settingsDraft.labelLaporanHasil || "").trim() || def.labelLaporanHasil,
      deskripsiPanelAdmin:
        (settingsDraft.deskripsiPanelAdmin || "").trim() || def.deskripsiPanelAdmin,
      pengaturanPaketSoal:
        data.settings.pengaturanPaketSoal ?? settingsDraft.pengaturanPaketSoal,
    };

    onUpdateData((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
    setSettingsDraft(nextSettings);

    const res = await syncSettingsToRealtimeDb(nextSettings, "admin");
    const savedAt = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    if (res.ok) {
      setSettingsSaveState({
        status: "saved",
        message: "Tersimpan & tersinkron ke Firebase",
        savedAt,
      });
      showToast("Pengaturan berhasil disimpan & disinkronkan ke Firebase Realtime Database.");
    } else {
      setSettingsSaveState({
        status: "saved_local",
        message: "Tersimpan di perangkat (mode lokal)",
        savedAt,
      });
      showToast("Pengaturan berhasil disimpan secara lokal.");
    }
  };

  const handleResetTextTitles = () => {
    const def = DEFAULT_APP_DATA.settings;
    setSettingsDraft((prev) => ({
      ...prev,
      subjudulLogin: def.subjudulLogin,
      deskripsiLogin: def.deskripsiLogin,
      judulKartuLogin: def.judulKartuLogin,
      subjudulKartuLogin: def.subjudulKartuLogin,
      teksFooterLogin: def.teksFooterLogin,
      labelPortalSiswa: def.labelPortalSiswa,
      deskripsiPortalSiswa: def.deskripsiPortalSiswa,
      judulDaftarUjian: def.judulDaftarUjian,
      judulRiwayatHasil: def.judulRiwayatHasil,
      labelLatihanMandiri: def.labelLatihanMandiri,
      judulLatihanMandiri: def.judulLatihanMandiri,
      deskripsiLatihanMandiri: def.deskripsiLatihanMandiri,
      labelLaporanHasil: def.labelLaporanHasil,
      deskripsiPanelAdmin: def.deskripsiPanelAdmin,
    }));
    showToast("Teks dikembalikan ke bawaan. Klik Simpan Pengaturan untuk menerapkan.");
  };

  const handleTestWebhook = async () => {
    const url = (settingsDraft.googleSheetsWebhookUrl || "").trim();
    if (!url) {
      setWebhookTestResult({
        ok: false,
        message: "Masukkan URL Web App Google Apps Script terlebih dahulu.",
      });
      return;
    }
    setTestingWebhook(true);
    setWebhookTestResult(null);
    const res = await testSheetsWebhook(url, settingsDraft);
    setTestingWebhook(false);
    if (res.ok) {
      setWebhookTestResult({
        ok: true,
        message: "Berhasil mengirim data uji coba ke Google Sheets.",
      });
      showToast("Uji kirim ke Google Sheets berhasil.");
    } else {
      setWebhookTestResult({
        ok: false,
        message: res.error,
      });
    }
  };

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      showToast("Script Google Apps Script disalin.");
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      showToast("Gagal menyalin otomatis. Silakan blok dan salin manual.");
    }
  };

  const handleSendSubmissionToSheets = async (sub: StudentSubmission) => {
    const res = await sendSubmissionToSheetsWebhook(sub, data.settings);
    const syncedAt = new Date().toISOString();
    const nextStatus: StudentSubmission["sheetsSyncStatus"] = res.ok ? "sent" : "failed";
    const nextMessage = res.ok ? "Terkirim ke Google Sheets" : res.error;
    onUpdateData((prev) => ({
      ...prev,
      submissions: prev.submissions.map((item) =>
        item.id === sub.id
          ? {
              ...item,
              sheetsSyncStatus: nextStatus,
              sheetsSyncMessage: nextMessage,
              sheetsSyncedAt: syncedAt,
            }
          : item
      ),
    }));
    void updateSubmissionSheetsStatusInRealtimeDb(sub.id, nextStatus, nextMessage, syncedAt);
    if (res.ok) {
      showToast(`Hasil ${sub.namaSiswa} dikirim ke Google Sheets.`);
    } else {
      showToast(`Gagal mengirim ke Google Sheets: ${res.error}`);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup-cbt-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("File backup JSON diunduh.");
  };

  const handleExportStandaloneHtml = async () => {
    if (exportingHtml) return;
    setExportingHtml(true);
    setHtmlExportStatus(null);
    const res = await downloadStandaloneIndexHtml(data, {
      includeSubmissions: includeSubInHtml,
    });
    setExportingHtml(false);
    if (res.ok) {
      const msg = `File index.html tunggal (${res.sizeKb} KB) berhasil diunduh dan siap diunggah ke Netlify / GitHub Pages / hosting.`;
      setHtmlExportStatus({ ok: true, message: msg, sizeKb: res.sizeKb });
      showToast(msg);
    } else {
      setHtmlExportStatus({ ok: false, message: res.error });
      showToast(res.error);
    }
  };

  const handleServerDownloadStandaloneHtml = () => {
    const started = triggerServerStandaloneDownload(data, {
      includeSubmissions: includeSubInHtml,
    });
    if (started) {
      const msg = "Unduhan langsung index.html dari server dimulai. Periksa folder Downloads browser Anda.";
      setHtmlExportStatus({ ok: true, message: msg });
      showToast(msg);
    } else {
      const msg = "Mode unduh server hanya aktif saat aplikasi dibuka lewat URL server. Gunakan tombol Unduh 1 File index.html di samping.";
      setHtmlExportStatus({ ok: false, message: msg });
      showToast(msg);
    }
  };

  const handleCopyStandaloneHtml = async () => {
    if (copyingHtml) return;
    setCopyingHtml(true);
    setHtmlExportStatus(null);
    const built = await buildStandaloneHtmlContent(data, {
      includeSubmissions: includeSubInHtml,
    });
    setCopyingHtml(false);
    if (!built.ok) {
      setHtmlExportStatus({ ok: false, message: built.error });
      showToast(built.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(built.html);
      const msg = `Seluruh kode index.html utuh (${built.sizeKb} KB) berhasil disalin ke clipboard. Tinggal tempel (Ctrl+V) ke file index.html.`;
      setHtmlExportStatus({ ok: true, message: msg, sizeKb: built.sizeKb });
      showToast(msg);
    } catch {
      const msg = "Browser membatasi salin clipboard untuk file ~1 MB. Gunakan tombol Unduh 1 File index.html atau Unduh via Server.";
      setHtmlExportStatus({ ok: false, message: msg, sizeKb: built.sizeKb });
      showToast(msg);
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const validation = validateImportedData(parsed);
        if (!validation.ok) {
          showToast(validation.error);
          return;
        }
        onUpdateData(() => validation.data);
        setSettingsDraft(validation.data.settings);
        void pushAllLocalDataToRealtimeDb(validation.data, "admin", true);
        showToast("Data aplikasi dipulihkan dari file JSON & disinkronkan.");
      } catch {
        showToast("File JSON rusak atau tidak dapat dibaca.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const navItems: Array<{
    id: AdminTabId;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
  }> = [
    { id: "ringkasan", label: "Ringkasan", shortLabel: "Ringkas", icon: <LayoutDashboard size={17} /> },
    {
      id: "ujian_token",
      label: "Ujian & Token",
      shortLabel: "Token",
      icon: <KeyRound size={17} />,
      adminOnly: true,
    },
    { id: "bank_soal", label: "Bank Soal & TP", shortLabel: "Soal", icon: <BookOpen size={17} /> },
    { id: "data_siswa", label: "Data Siswa", shortLabel: "Siswa", icon: <Users size={17} /> },
    { id: "koreksi_nilai", label: "Nilai & Koreksi", shortLabel: "Nilai", icon: <FileSpreadsheet size={17} /> },
    { id: "nilai_raport", label: "Nilai Raport", shortLabel: "Raport", icon: <Award size={17} /> },
    {
      id: "identitas_backup",
      label: "Pengaturan",
      shortLabel: "Setelan",
      icon: <Settings size={17} />,
      adminOnly: true,
    },
  ];

  const inputClass =
    "w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40";
  const cardClass = "rounded-3xl liquid-glass";
  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="min-h-screen emerald-ambient-canvas flex flex-col lg:flex-row">
      {/* Compact Telegram Top App Bar (Mobile & Tablet) */}
      <header className="lg:hidden sticky top-0 z-30 tg-topbar px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <SchoolLogo
            logoUrl={data.settings.logoUrl}
            schoolName={data.settings.namaSekolah}
            size="sm"
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50 truncate">
              {isAdmin ? "Admin Panel" : "Panel Guru"}
            </div>
            <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70 truncate">
              {data.settings.namaSekolah}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <UserAvatar
            role={session.role}
            name={session.displayName}
            size="sm"
            className="ring-2 ring-emerald-500/25"
          />
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 transition-colors cursor-pointer"
            aria-label="Ubah tema"
            title="Ubah tema"
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-w-[44px] min-h-[44px] rounded-2xl flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 transition-colors cursor-pointer"
            aria-label="Keluar akun"
            title="Keluar akun"
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      {/* Desktop Telegram Sidebar */}
      <aside className="hidden lg:flex lg:w-72 shrink-0 liquid-glass-strong border-r border-emerald-900/10 dark:border-white/10 p-5 flex-col justify-between gap-6 lg:sticky lg:top-0 lg:h-screen rounded-none">
        <div className="space-y-6">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-3 min-w-0">
              <SchoolLogo
                logoUrl={data.settings.logoUrl}
                schoolName={data.settings.namaSekolah}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50 truncate">
                  {isAdmin ? "Admin Panel" : "Panel Guru"}
                </div>
                <div className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65 truncate">
                  {data.settings.namaSekolah}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="min-w-[40px] min-h-[40px] rounded-2xl flex items-center justify-center hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 transition-colors shrink-0 cursor-pointer"
              aria-label="Ubah tema"
              title="Ubah tema"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex flex-col gap-1.5" aria-label="Menu Kontrol Admin">
            {visibleNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-[13px] font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === "koreksi_nilai" && pendingEssayCount > 0 && (
                    <span
                      className={`text-[11px] font-mono-tabular font-bold px-2 py-0.5 rounded-full ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {pendingEssayCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile & Logout Card */}
        <div className="rounded-3xl bg-[#022C22] text-white p-4 space-y-3.5 border border-emerald-500/25 shadow-lg">
          <div className="flex items-center gap-3">
            <UserAvatar
              role={session.role}
              name={session.displayName}
              size="md"
              className="ring-2 ring-emerald-400/35"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{session.displayName}</div>
              <div className="text-xs text-emerald-200/80">
                {isAdmin ? "Akses Penuh Administrator" : "Akses Pengampu Ujian"}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-emerald-700/60 hover:bg-emerald-600 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut size={14} />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>

      {/* Floating Bottom Navigation Dock (Mobile & Tablet) */}
      <nav
        className="lg:hidden fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-xl tg-floating-dock rounded-[26px] p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar"
        aria-label="Navigasi Bawah Admin"
      >
        {visibleNavItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative min-w-[60px] flex-1 min-h-[48px] px-2 py-1.5 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-all cursor-pointer shrink-0 ${
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full leading-tight">{item.shortLabel}</span>
              {item.id === "koreksi_nilai" && pendingEssayCount > 0 && (
                <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-mono-tabular font-bold flex items-center justify-center">
                  {pendingEssayCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main className="flex-1 px-4 py-5 md:px-8 md:py-8 pb-24 lg:pb-8 max-w-5xl w-full mx-auto space-y-6">
        {/* Floating Toast Notification */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-24 lg:bottom-5 right-4 left-4 sm:left-auto z-50 max-w-md rounded-2xl bg-emerald-700 dark:bg-emerald-600 text-white px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-2xl border border-emerald-400/40 animate-toast-in"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <Check size={14} />
              </span>
              <span className="leading-snug">{toastMsg}</span>
            </span>
            <button
              type="button"
              onClick={() => setToastMsg("")}
              className="p-1.5 hover:bg-white/20 rounded-xl shrink-0 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* TAB 1: RINGKASAN */}
        {activeTab === "ringkasan" && (
          <div className="space-y-6">
            {/* Clean Institutional Header */}
            <section className={`${cardClass} p-6 flex flex-col md:flex-row md:items-center justify-between gap-5`}>
              <div className="flex items-start gap-4 min-w-0">
                <SchoolLogo
                  logoUrl={data.settings.logoUrl}
                  schoolName={data.settings.namaSekolah}
                  size="md"
                />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {data.settings.namaSekolah} · {data.settings.tahunAjaran}
                  </div>
                  <h1
                    className={`${getTitleFontClass(
                      data.settings.ukuranFontJudul,
                      "hero"
                    )} font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50`}
                  >
                    {data.settings.judulAplikasi}
                  </h1>
                  <p className="text-xs sm:text-sm text-emerald-800/75 dark:text-emerald-200/75 max-w-xl">
                    {isAdmin
                      ? data.settings.deskripsiPanelAdmin ||
                        "Kelola token mata pelajaran, susun bank soal beserta Tujuan Pembelajaran (TP), dan tinjau hasil penilaian otomatis berbasis AI."
                      : "Susun bank soal beserta Tujuan Pembelajaran (TP), pantau data peserta, dan tinjau hasil penilaian otomatis berbasis AI."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab("ujian_token")}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Kelola Token
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab("bank_soal")}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Bank Soal &amp; TP
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab("koreksi_nilai")}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Nilai &amp; Koreksi ({pendingEssayCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("nilai_raport")}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-600/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/20 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Nilai Raport
                </button>
              </div>
            </section>

            {/* Quiet 4-Column KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className={`${cardClass} p-4`}>
                <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Mata Pelajaran Aktif
                </div>
                <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
                  {data.subjects.filter((s) => s.aktif).length}
                  <span className="text-sm font-normal text-emerald-800/55 dark:text-emerald-200/55">
                    /{data.subjects.length}
                  </span>
                </div>
              </div>
              <div className={`${cardClass} p-4`}>
                <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Total Butir Soal
                </div>
                <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
                  {data.questions.length}
                </div>
              </div>
              <div className={`${cardClass} p-4`}>
                <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Peserta Terdaftar
                </div>
                <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
                  {data.students.length}
                </div>
              </div>
              <div className={`${cardClass} p-4`}>
                <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Ujian Dikumpulkan
                </div>
                <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
                  {data.submissions.length}
                </div>
              </div>
            </div>

            {/* Minimalist Token Quick Board (Admin) / Subject Overview Board (Guru) */}
            <section className={`${cardClass} overflow-hidden`}>
              <div className="px-5 py-4 border-b border-emerald-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                    {isAdmin ? "Token Ujian Aktif" : "Daftar Mata Pelajaran Ujian"}
                  </h2>
                  <p className="text-xs text-emerald-800/65 dark:text-emerald-200/65">
                    {isAdmin
                      ? "Klik kode token untuk menyalin sebelum dibagikan ke siswa (khusus Administrator)."
                      : "Ringkasan mata pelajaran, durasi, dan KKM aktif. Pengelolaan token khusus akses Administrator."}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-2xl bg-emerald-950/6 dark:bg-white/6 p-1 gap-0.5">
                    {["SEMUA", ...STANDARD_CLASSES].map((clsOpt) => {
                      const active = subjectClassFilter === clsOpt;
                      return (
                        <button
                          key={clsOpt}
                          type="button"
                          onClick={() => setSubjectClassFilter(clsOpt)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? "bg-white dark:bg-emerald-800 text-emerald-950 dark:text-white shadow-xs"
                              : "text-emerald-900/65 dark:text-emerald-100/65 hover:text-emerald-950"
                          }`}
                        >
                          {clsOpt === "SEMUA" ? "Semua" : clsOpt}
                        </button>
                      );
                    })}
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleGenerateAllTokens}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw size={13} />
                      <span>Acak Semua</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-emerald-900/8 dark:divide-white/8">
                {filteredSubjects.map((subj) => {
                  const subjTheme = getSubjectTheme(subj.nama, subj.kode);
                  const subjKelas = getSubjectClass(subj);
                  const subjQCount = data.questions.filter(
                    (q) =>
                      q.mataPelajaran === subj.nama &&
                      getQuestionClass(q, data.subjects) === subjKelas
                  ).length;

                  return (
                    <div
                      key={subj.id}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-emerald-500/4 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${subjTheme.iconWrap}`}
                        >
                          <SubjectIcon iconKey={subjTheme.key} size={15} />
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold shrink-0">
                          {subjKelas}
                        </span>
                        <span className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 truncate">
                          {subj.nama}
                        </span>
                        <span className="text-xs text-emerald-800/55 dark:text-emerald-200/55 font-mono-tabular hidden sm:inline">
                          {subj.durasiMenit}m · KKM {subj.kktp}
                        </span>
                      </div>

                      {isAdmin ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyToken(subj)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 font-mono-tabular text-xs font-bold tracking-wider cursor-pointer"
                            title="Salin token"
                          >
                            <span>{subj.token}</span>
                            {copiedTokenId === subj.id ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleGenerateToken(subj.id, subj.kode)}
                            className="p-1.5 rounded-lg text-emerald-800/65 dark:text-emerald-200/65 hover:bg-emerald-500/10 cursor-pointer"
                            title="Acak ulang token"
                          >
                            <RefreshCw size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5 shrink-0 text-xs font-mono-tabular">
                          <span className="text-emerald-800/70 dark:text-emerald-200/70">
                            {subjQCount} Soal
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md font-semibold ${
                              subj.aktif
                                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                : "bg-zinc-500/12 text-zinc-600 dark:text-zinc-400"
                            }`}
                          >
                            {subj.aktif ? "Aktif" : "Nonaktif"}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: MANAJEMEN UJIAN & TOKEN (ADMIN ONLY) */}
        {activeTab === "ujian_token" && isAdmin && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Manajemen Ujian &amp; Token
                </h2>
                <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Atur token, status aktif, durasi, dan KKTP per mata pelajaran.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleGenerateAllTokens}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 bg-white/75 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 cursor-pointer"
                >
                  <RefreshCw size={14} />
                  <span>Acak Semua Token</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingSubject({
                      id: "",
                      nama: "",
                      kode: "",
                      kelas: "Kelas V",
                      deskripsi: "",
                      durasiMenit: 90,
                      kktp: 75,
                      token: generateRandomToken(),
                      aktif: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Tambah Mapel</span>
                </button>
              </div>
            </div>

            {/* Kontrol Akses Menu Remidial & Tugas Siswa (Admin Only) */}
            <div className={`${cardClass} p-5 space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-50">
                    Kontrol Akses Remidial &amp; Tugas Siswa
                  </h3>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                    Secara bawaan menu Remidial dan Tugas terkunci. Buka akses di bawah saat siswa diizinkan mengerjakan.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-emerald-900/10 dark:border-white/10 bg-[#f4f9f6] dark:bg-[#0d221c] p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-1.5">
                      {data.settings.aksesMenuRemidial ? (
                        <Unlock size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Lock size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span>Remidial Siswa</span>
                    </div>
                    <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70 mt-0.5">
                      {data.settings.aksesMenuRemidial
                        ? "Terbuka — Siswa dapat mengakses remidial"
                        : "Terkunci — Menunggu izin Admin"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleStudentMenuAccess("aksesMenuRemidial")}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                      data.settings.aksesMenuRemidial
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border border-amber-500/35"
                    }`}
                  >
                    {data.settings.aksesMenuRemidial ? "Terbuka (Klik Kunci)" : "Terkunci (Klik Buka)"}
                  </button>
                </div>

                <div className="rounded-2xl border border-emerald-900/10 dark:border-white/10 bg-[#f4f9f6] dark:bg-[#0d221c] p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-1.5">
                      {data.settings.aksesMenuTugas ? (
                        <Unlock size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Lock size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span>Tugas Siswa</span>
                    </div>
                    <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70 mt-0.5">
                      {data.settings.aksesMenuTugas
                        ? "Terbuka — Siswa dapat mengerjakan tugas"
                        : "Terkunci — Menunggu izin Admin"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleStudentMenuAccess("aksesMenuTugas")}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                      data.settings.aksesMenuTugas
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border border-amber-500/35"
                    }`}
                  >
                    {data.settings.aksesMenuTugas ? "Terbuka (Klik Kunci)" : "Terkunci (Klik Buka)"}
                  </button>
                </div>
              </div>
            </div>

            {/* Class Filter Bar */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {["SEMUA", ...STANDARD_CLASSES].map((clsOpt) => {
                const count =
                  clsOpt === "SEMUA"
                    ? data.subjects.length
                    : data.subjects.filter((s) => getSubjectClass(s) === clsOpt).length;
                const active = subjectClassFilter === clsOpt;
                return (
                  <button
                    key={clsOpt}
                    type="button"
                    onClick={() => setSubjectClassFilter(clsOpt)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-emerald-600 text-white"
                        : "bg-white/75 dark:bg-emerald-950/40 border border-emerald-900/10 dark:border-white/10 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10"
                    }`}
                  >
                    {clsOpt === "SEMUA" ? "Semua" : clsOpt} ({count})
                  </button>
                );
              })}
            </div>

            <div className={`${cardClass} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-emerald-900/10 dark:border-white/10 text-xs text-emerald-800/70 dark:text-emerald-200/70">
                      <th className="py-3 px-4 font-semibold">Mata Pelajaran</th>
                      <th className="py-3 px-4 font-semibold">Aturan</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Token</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/8 dark:divide-white/8">
                    {filteredSubjects.map((subject) => {
                      const subjTheme = getSubjectTheme(subject.nama, subject.kode);
                      const subjKelas = getSubjectClass(subject);
                      const count = data.questions.filter(
                        (q) =>
                          q.mataPelajaran === subject.nama &&
                          getQuestionClass(q, data.subjects) === subjKelas
                      ).length;

                      return (
                        <tr key={subject.id} className="hover:bg-emerald-500/4">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${subjTheme.iconWrap}`}
                              >
                                <SubjectIcon iconKey={subjTheme.key} size={15} />
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold shrink-0">
                                    {subjKelas}
                                  </span>
                                  <span className="font-semibold text-emerald-950 dark:text-emerald-50">
                                    {subject.nama}
                                  </span>
                                </div>
                                <div className="text-[11px] text-emerald-800/60 dark:text-emerald-200/60 font-mono-tabular mt-0.5">
                                  {subject.kode} · {count} Soal
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs font-mono-tabular text-emerald-900/80 dark:text-emerald-100/80 whitespace-nowrap">
                            {subject.durasiMenit}m · KKM {subject.kktp}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleToggleSubjectActive(subject.id)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                subject.aktif
                                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                  : "bg-zinc-500/12 text-zinc-600 dark:text-zinc-400"
                              }`}
                            >
                              {subject.aktif ? "Aktif" : "Nonaktif"}
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <input
                                id={`token-${subject.id}`}
                                type="text"
                                value={subject.token}
                                onChange={(e) =>
                                  handleManualTokenChange(subject.id, e.target.value)
                                }
                                aria-label={`Token ${subject.nama}`}
                                className="w-24 px-2.5 py-1 rounded-lg bg-white dark:bg-emerald-950/60 border border-emerald-900/15 dark:border-white/15 font-mono-tabular text-xs font-bold uppercase text-emerald-950 dark:text-emerald-50 text-center"
                              />
                              <button
                                type="button"
                                onClick={() => handleGenerateToken(subject.id, subject.kode)}
                                className="p-1.5 rounded-lg hover:bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                                title="Acak Token"
                              >
                                <RefreshCw size={13} />
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingSubject(structuredClone(subject))}
                                className="p-1.5 rounded-lg hover:bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                                title="Edit Mata Pelajaran"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSubject(subject)}
                                className="p-1.5 rounded-lg hover:bg-red-500/12 text-red-600 cursor-pointer"
                                title="Hapus Mata Pelajaran"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: BANK SOAL & TP */}
        {activeTab === "bank_soal" && (
          <QuestionBankTab
            subjects={data.subjects}
            questions={data.questions}
            practiceQuestions={data.practiceQuestions}
            remedialQuestions={data.remedialQuestions}
            settings={data.settings}
            onUpdatePackageRule={handleUpdateQuestionPackageRule}
            onSaveQuestion={handleSaveQuestion}
            onDeleteQuestion={handleDeleteQuestion}
          />
        )}

        {/* TAB 4: DATA SISWA */}
        {activeTab === "data_siswa" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Data Siswa
                </h2>
                <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                  Digunakan untuk daftar otomatis saat siswa masuk ujian.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 bg-white/75 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 cursor-pointer"
                >
                  <Upload size={14} />
                  <span>Impor Massal</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingStudent({
                      id: "",
                      nama: "",
                      kelas: "Kelas V",
                      noAbsen: 1,
                      jenisKelamin: "L",
                    })
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus size={15} />
                  <span>Tambah Siswa</span>
                </button>
              </div>
            </div>

            <div className={`${cardClass} p-3.5 flex flex-col sm:flex-row sm:items-center gap-3`}>
              <div className="flex items-center gap-1 shrink-0 flex-wrap">
                {["SEMUA", ...STANDARD_CLASSES].map((clsOpt) => {
                  const count =
                    clsOpt === "SEMUA"
                      ? data.students.length
                      : data.students.filter((st) => normalizeKelas(st.kelas) === clsOpt).length;
                  const active = studentClassFilter === clsOpt;
                  return (
                    <button
                      key={clsOpt}
                      type="button"
                      onClick={() => setStudentClassFilter(clsOpt)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-emerald-600 text-white"
                          : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
                      }`}
                    >
                      {clsOpt === "SEMUA" ? "Semua" : clsOpt} ({count})
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari nama siswa, kelas, atau no absen..."
                className={inputClass}
              />
            </div>

            <div className={`${cardClass} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-emerald-900/10 dark:border-white/10 text-xs text-emerald-800/70 dark:text-emerald-200/70">
                      <th className="py-3 px-4 font-semibold">Nama Lengkap</th>
                      <th className="py-3 px-4 font-semibold">Kelas</th>
                      <th className="py-3 px-4 font-semibold text-right">No Absen</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/8 dark:divide-white/8">
                    {filteredStudents.map((stu) => {
                      const stuGender = inferStudentGender(stu.nama, stu.jenisKelamin);
                      return (
                      <tr key={stu.id} className="hover:bg-emerald-500/4">
                        <td className="py-2.5 px-4 font-medium text-emerald-950 dark:text-emerald-50">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar
                              role={UserRole.SISWA}
                              name={stu.nama}
                              jenisKelamin={stuGender}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate">{stu.nama}</div>
                              <div className="text-[10px] text-emerald-800/60 dark:text-emerald-200/60 font-semibold">
                                {stuGender === "P" ? "Perempuan" : "Laki-laki"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-emerald-800 dark:text-emerald-200">
                          {stu.kelas}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-emerald-950 dark:text-emerald-50">
                          {stu.noAbsen}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingStudent(structuredClone(stu))}
                              className="p-1.5 rounded-lg hover:bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 cursor-pointer"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextStudents = data.students.filter((s) => s.id !== stu.id);
                                onUpdateData((prev) => ({
                                  ...prev,
                                  students: prev.students.filter((s) => s.id !== stu.id),
                                }));
                                void syncStudentsToRealtimeDb(nextStudents, actorRole);
                                showToast(`Data ${stu.nama} dihapus.`);
                              }}
                              className="p-1.5 rounded-lg hover:bg-red-500/12 text-red-600 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: KOREKSI URAIAN, REMIDIAL & NILAI FINAL */}
        {activeTab === "koreksi_nilai" && (
          <SubmissionReviewTab
            submissions={data.submissions}
            questions={data.questions}
            remedialQuestions={data.remedialQuestions}
            subjects={data.subjects}
            webhookUrl={data.settings.googleSheetsWebhookUrl}
            onUpdateSubmission={handleUpdateSubmission}
            onDeleteSubmission={handleDeleteSubmission}
            onSendToSheets={handleSendSubmissionToSheets}
          />
        )}

        {/* TAB 5B: NILAI RAPORT (GURU & ADMIN) */}
        {activeTab === "nilai_raport" && (
          <RaportTab
            students={data.students}
            subjects={data.subjects}
            submissions={data.submissions}
            taskSubmissions={data.taskSubmissions || []}
            onUpdateStudentAttitude={handleUpdateStudentAttitude}
          />
        )}

        {/* TAB 6: PENGATURAN (ADMIN ONLY) */}
        {activeTab === "identitas_backup" && isAdmin && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                Pengaturan Aplikasi
              </h2>
              <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                Kelola identitas sekolah, judul tulisan setiap halaman, koneksi Firebase Realtime Database, Google Sheets, dan unduh 1 file index.html.
              </p>
            </div>

            {/* Sub-Tabs Segmented Control */}
            <div className="inline-flex flex-wrap p-1.5 rounded-2xl bg-emerald-950/6 dark:bg-white/6 border border-emerald-900/10 dark:border-white/10 gap-1">
              {[
                { id: "identitas", label: "Identitas & Akses", icon: <Settings size={14} /> },
                { id: "teks", label: "Judul & Teks Halaman", icon: <Type size={14} /> },
                { id: "firebase", label: "Firebase Cloud", icon: <Cloud size={14} /> },
                { id: "webhook", label: "Google Sheets", icon: <FileSpreadsheet size={14} /> },
                { id: "backup", label: "Unduh HTML & Backup", icon: <Database size={14} /> },
              ].map((sub) => {
                const active = settingsSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSettingsSubTab(sub.id as SettingsSubTabId)}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? "bg-white dark:bg-emerald-800 text-emerald-950 dark:text-white shadow-xs"
                        : "text-emerald-900/70 dark:text-emerald-100/70 hover:text-emerald-950 dark:hover:text-white"
                    }`}
                  >
                    {sub.icon}
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>

            {settingsSubTab === "firebase" ? (
              <FirebaseSettingsTab
                data={data}
                firebaseStatus={firebaseStatus}
                onFirebaseConfigChanged={onFirebaseConfigChanged}
                onToast={showToast}
                cardClass={cardClass}
                inputClass={inputClass}
              />
            ) : settingsSubTab !== "backup" ? (
              <form onSubmit={handleSaveSettings} className={`${cardClass} p-6 space-y-6`}>
                {/* SUB-TAB 1: IDENTITAS & AKSES */}
                {settingsSubTab === "identitas" && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Judul Utama Asesmen
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.judulAplikasi}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, judulAplikasi: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Ukuran Font Judul ({normalizeTitleFontSize(settingsDraft.ukuranFontJudul)}px)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={normalizeTitleFontSize(settingsDraft.ukuranFontJudul)}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                ukuranFontJudul: Number(e.target.value),
                              })
                            }
                            className="px-3 py-2 rounded-lg bg-white dark:bg-emerald-950/60 border border-emerald-900/15 dark:border-white/15 text-sm font-mono-tabular text-emerald-950 dark:text-emerald-50"
                          >
                            {TITLE_FONT_STEPS.map((sz) => (
                              <option key={sz} value={sz}>
                                {sz} px
                              </option>
                            ))}
                          </select>

                          {[
                            { label: "Kecil", val: 20 },
                            { label: "Standar", val: 28 },
                            { label: "Besar", val: 36 },
                            { label: "Ekstra", val: 44 },
                          ].map((preset) => {
                            const active =
                              normalizeTitleFontSize(settingsDraft.ukuranFontJudul) === preset.val;
                            return (
                              <button
                                key={preset.val}
                                type="button"
                                onClick={() =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    ukuranFontJudul: preset.val,
                                  })
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? "bg-emerald-600 text-white"
                                    : "bg-emerald-500/8 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/15"
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="md:col-span-2 rounded-xl emerald-hero-surface px-4 py-3 text-white flex items-center gap-3 overflow-hidden">
                        <SchoolLogo
                          logoUrl={settingsDraft.logoUrl}
                          schoolName={settingsDraft.namaSekolah}
                          size="md"
                        />
                        <div
                          className={`${getTitleFontClass(
                            settingsDraft.ukuranFontJudul,
                            "hero"
                          )} font-extrabold tracking-tight truncate`}
                        >
                          {settingsDraft.judulAplikasi || "Asesmen Sumatif Akhir Semester Ganjil"}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Nama Sekolah / Institusi
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.namaSekolah}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, namaSekolah: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Tahun Ajaran / Keterangan
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.tahunAjaran}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, tahunAjaran: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Logo Sekolah (PNG Transparan Tanpa Frame)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={settingsDraft.logoUrl}
                            onChange={(e) =>
                              setSettingsDraft({ ...settingsDraft, logoUrl: e.target.value })
                            }
                            placeholder="Tempel URL gambar atau unggah file PNG transparan..."
                            className={`flex-1 min-w-[220px] ${inputClass}`}
                          />
                          <label className="px-3.5 py-2 rounded-lg border border-emerald-900/15 dark:border-white/15 bg-emerald-500/8 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer shrink-0">
                            Unggah PNG
                            <input
                              type="file"
                              accept="image/png,image/webp,image/svg+xml,image/*"
                              onChange={handleLogoUpload}
                              className="hidden"
                            />
                          </label>
                          {settingsDraft.logoUrl && (
                            <button
                              type="button"
                              onClick={() => setSettingsDraft({ ...settingsDraft, logoUrl: "" })}
                              className="px-3 py-2 rounded-lg border border-red-500/25 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Password Admin
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.passwordAdmin}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, passwordAdmin: e.target.value })
                          }
                          className={`${inputClass} font-mono-tabular`}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                          Password Guru
                        </label>
                        <input
                          type="text"
                          value={settingsDraft.passwordGuru}
                          onChange={(e) =>
                            setSettingsDraft({ ...settingsDraft, passwordGuru: e.target.value })
                          }
                          className={`${inputClass} font-mono-tabular`}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-emerald-900/10 dark:border-white/10 space-y-3">
                      <label className="flex items-center gap-2.5 text-sm text-emerald-950 dark:text-emerald-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settingsDraft.tampilkanNilaiKeSiswa}
                          onChange={(e) =>
                            setSettingsDraft({
                              ...settingsDraft,
                              tampilkanNilaiKeSiswa: e.target.checked,
                            })
                          }
                          className="accent-emerald-600 w-4 h-4"
                        />
                        <span>Tampilkan skor akhir langsung ke siswa setelah selesai ujian</span>
                      </label>

                      <div className="rounded-xl border border-emerald-900/10 dark:border-white/10 bg-emerald-500/5 p-4 space-y-2.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <Lock size={13} />
                          <span>Izin Akses Remidial &amp; Tugas Siswa</span>
                        </div>
                        <p className="text-[11px] text-emerald-800/75 dark:text-emerald-200/75">
                          Remidial dan Tugas secara default terkunci. Centang di bawah ini lalu klik Simpan Pengaturan (atau atur langsung dari menu Ujian &amp; Token).
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50 cursor-pointer rounded-lg bg-white/70 dark:bg-emerald-950/50 border border-emerald-900/10 dark:border-white/10 px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={Boolean(settingsDraft.aksesMenuRemidial)}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  aksesMenuRemidial: e.target.checked,
                                })
                              }
                              className="accent-emerald-600 w-4 h-4"
                            />
                            <span className="font-semibold">
                              Buka Akses Remidial Siswa
                            </span>
                          </label>

                          <label className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50 cursor-pointer rounded-lg bg-white/70 dark:bg-emerald-950/50 border border-emerald-900/10 dark:border-white/10 px-3 py-2.5">
                            <input
                              type="checkbox"
                              checked={Boolean(settingsDraft.aksesMenuTugas)}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  aksesMenuTugas: e.target.checked,
                                })
                              }
                              className="accent-emerald-600 w-4 h-4"
                            />
                            <span className="font-semibold">
                              Buka Akses Tugas Siswa
                            </span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-TAB 2: EDIT JUDUL & TEKS HALAMAN */}
                {settingsSubTab === "teks" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-900/10 dark:border-white/10">
                      <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                        Sesuaikan tulisan judul, subjudul, dan deskripsi pada tiap halaman.
                      </p>
                      <button
                        type="button"
                        onClick={handleResetTextTitles}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-900/15 dark:border-white/15 text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        <span>Pulihkan Teks Bawaan</span>
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Halaman Login
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Subjudul Atas Login
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.subjudulLogin || ""}
                            onChange={(e) =>
                              setSettingsDraft({ ...settingsDraft, subjudulLogin: e.target.value })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Judul Kotak Masuk
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.judulKartuLogin || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                judulKartuLogin: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Subjudul Kotak Masuk
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.subjudulKartuLogin || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                subjudulKartuLogin: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Teks Footer Login
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.teksFooterLogin || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                teksFooterLogin: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Deskripsi Banner Login
                          </label>
                          <textarea
                            rows={2}
                            value={settingsDraft.deskripsiLogin || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                deskripsiLogin: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-emerald-900/10 dark:border-white/10 space-y-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Portal &amp; Hasil Siswa
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Label Atas Portal Siswa
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.labelPortalSiswa || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                labelPortalSiswa: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Judul Daftar Mata Pelajaran
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.judulDaftarUjian || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                judulDaftarUjian: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Judul Halaman Riwayat &amp; TP
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.judulRiwayatHasil || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                judulRiwayatHasil: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Label Atas Laporan Hasil
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.labelLaporanHasil || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                labelLaporanHasil: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Petunjuk Banner Portal Siswa
                          </label>
                          <textarea
                            rows={2}
                            value={settingsDraft.deskripsiPortalSiswa || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                deskripsiPortalSiswa: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-emerald-900/10 dark:border-white/10 space-y-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Tugas Siswa &amp; Panel Admin
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Label Atas Menu Tugas
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.labelLatihanMandiri || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                labelLatihanMandiri: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Judul Utama Menu Tugas
                          </label>
                          <input
                            type="text"
                            value={settingsDraft.judulLatihanMandiri || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                judulLatihanMandiri: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Deskripsi Menu Tugas
                          </label>
                          <textarea
                            rows={2}
                            value={settingsDraft.deskripsiLatihanMandiri || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                deskripsiLatihanMandiri: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                            Deskripsi Ringkasan Panel Admin / Guru
                          </label>
                          <textarea
                            rows={2}
                            value={settingsDraft.deskripsiPanelAdmin || ""}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                deskripsiPanelAdmin: e.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-TAB 3: GOOGLE SHEETS WEBHOOK */}
                {settingsSubTab === "webhook" && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                        Kirim Hasil Otomatis ke Google Sheets (Webhook URL)
                      </h3>
                      <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5">
                        Saat siswa menekan &ldquo;Selesai Ujian&rdquo;, Nama Siswa, Kelas, No Absen, Mata Pelajaran, Skor Akhir, TP Tercapai, TP Belum Tercapai, dan Catatan Pelanggaran otomatis terkirim ke Google Apps Script.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                        URL Web App Google Apps Script
                      </label>
                      <input
                        type="url"
                        value={settingsDraft.googleSheetsWebhookUrl || ""}
                        onChange={(e) => {
                          setWebhookTestResult(null);
                          setSettingsDraft({
                            ...settingsDraft,
                            googleSheetsWebhookUrl: e.target.value,
                          });
                        }}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className={`${inputClass} font-mono`}
                      />
                    </div>

                    <label className="flex items-center gap-2.5 text-sm text-emerald-950 dark:text-emerald-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsDraft.googleSheetsAutoSend !== false}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            googleSheetsAutoSend: e.target.checked,
                          })
                        }
                        className="accent-emerald-600 w-4 h-4"
                      />
                      <span>Kirim hasil ujian otomatis saat siswa menekan tombol &ldquo;Selesai Ujian&rdquo;</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTestWebhook()}
                        disabled={testingWebhook}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-900/15 dark:border-white/15 bg-emerald-500/8 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer disabled:opacity-50"
                      >
                        {testingWebhook ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Send size={14} />
                        )}
                        <span>{testingWebhook ? "Mengirim..." : "Uji Kirim Webhook"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowAppsScript((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-900/15 dark:border-white/15 hover:bg-emerald-500/10 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
                      >
                        <Code2 size={14} />
                        <span>
                          {showAppsScript ? "Tutup Script" : "Lihat & Salin Script"}
                        </span>
                      </button>
                    </div>

                    {webhookTestResult && (
                      <div
                        className={`rounded-lg px-3.5 py-2.5 text-xs font-medium border ${
                          webhookTestResult.ok
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-100"
                            : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                        }`}
                      >
                        {webhookTestResult.message}
                      </div>
                    )}

                    {showAppsScript && (
                      <div className="rounded-xl bg-emerald-950/90 text-emerald-50 p-4 space-y-3 border border-emerald-500/20">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-emerald-200">
                            Deploy di Google Sheets &rarr; Ekstensi &rarr; Apps Script sebagai Web App (Anyone).
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyAppsScript()}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            {copiedScript ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedScript ? "Tersalin" : "Salin Script"}</span>
                          </button>
                        </div>
                        <pre className="text-[11px] leading-relaxed font-mono overflow-x-auto p-3 rounded-lg bg-black/35 text-emerald-100">
                          <code>{GOOGLE_APPS_SCRIPT_TEMPLATE}</code>
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4 border-t border-emerald-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-medium flex items-center gap-2 min-w-0">
                    {settingsSaveState.status === "saving" ? (
                      <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                        <Loader2 size={14} className="animate-spin shrink-0" />
                        <span>{settingsSaveState.message}</span>
                      </span>
                    ) : hasUnsavedSettings ? (
                      <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                        <span>Ada perubahan belum disimpan</span>
                      </span>
                    ) : settingsSaveState.status === "saved" ||
                      settingsSaveState.status === "saved_local" ? (
                      <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                        <span className="w-4 h-4 rounded-full bg-emerald-500/15 flex items-center justify-center shrink-0">
                          <Check size={11} />
                        </span>
                        <span>
                          {settingsSaveState.message}
                          {settingsSaveState.savedAt ? ` (${settingsSaveState.savedAt})` : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="text-emerald-800/60 dark:text-emerald-200/60">
                        Semua perubahan sudah tersimpan
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={settingsSaveState.status === "saving"}
                    className={`inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-65 shadow-sm ${
                      settingsSaveState.status === "saving"
                        ? "bg-emerald-600"
                        : !hasUnsavedSettings &&
                          (settingsSaveState.status === "saved" ||
                            settingsSaveState.status === "saved_local")
                        ? "bg-emerald-500 hover:bg-emerald-600 animate-save-pulse"
                        : hasUnsavedSettings
                        ? "bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-500/35"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {settingsSaveState.status === "saving" ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : !hasUnsavedSettings &&
                      (settingsSaveState.status === "saved" ||
                        settingsSaveState.status === "saved_local") ? (
                      <>
                        <Check size={15} />
                        <span>Tersimpan!</span>
                      </>
                    ) : (
                      <>
                        <Save size={15} />
                        <span>
                          {hasUnsavedSettings ? "Simpan Perubahan" : "Simpan Pengaturan"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              /* SUB-TAB 4: BACKUP & RESET */
              <div className="space-y-4">
                <section className={`${cardClass} p-6 space-y-4`}>
                  <div>
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                      Unduh Satu File index.html Utuh (Siap Hosting Netlify / GitHub Pages / cPanel)
                    </h3>
                    <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5 leading-relaxed">
                      Mengemas seluruh aplikasi CBT lengkap—desain, logo sekolah, koneksi Firebase Realtime Database, URL Google Sheets Webhook, token aktif, daftar siswa ({data.students.length} siswa), bank soal ujian ({data.questions.length} soal), soal tugas ({data.practiceQuestions.length} soal), dan soal remidial ({data.remedialQuestions.length} soal)—ke dalam 1 file <span className="font-mono font-semibold">index.html</span> mandiri tanpa perlu instalasi server.
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-100 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSubInHtml}
                      onChange={(e) => setIncludeSubInHtml(e.target.checked)}
                      className="accent-emerald-600 w-4 h-4"
                    />
                    <span>
                      Sertakan riwayat nilai siswa yang sudah terkumpul ({data.submissions.length} data)
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExportStandaloneHtml()}
                      disabled={exportingHtml}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shadow-xs"
                    >
                      {exportingHtml ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Download size={15} />
                      )}
                      <span>
                        {exportingHtml
                          ? "Mengemas 1 file index.html..."
                          : "Unduh 1 File index.html (Siap Hosting)"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleServerDownloadStandaloneHtml}
                      disabled={exportingHtml}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 bg-emerald-500/8 hover:bg-emerald-500/15 text-emerald-900 dark:text-emerald-100 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      title="Gunakan tombol ini jika browser memblokir unduhan otomatis"
                    >
                      <Code2 size={14} />
                      <span>Unduh Langsung (via Server)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyStandaloneHtml()}
                      disabled={copyingHtml || exportingHtml}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 hover:bg-emerald-500/10 text-emerald-900 dark:text-emerald-100 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {copyingHtml ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Copy size={14} />
                      )}
                      <span>{copyingHtml ? "Menyalin..." : "Salin Kode HTML"}</span>
                    </button>
                  </div>

                  {exportingHtml && (
                    <div className="rounded-2xl px-3.5 py-2.5 text-xs bg-emerald-500/10 border border-emerald-500/25 text-emerald-900 dark:text-emerald-100">
                      Sedang menyiapkan paket satu file <span className="font-mono font-semibold">index.html</span> (jika baru pertama kali, server otomatis melakukan build sekitar 3–8 detik)...
                    </div>
                  )}

                  {htmlExportStatus && !exportingHtml && (
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium border ${
                        htmlExportStatus.ok
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-100"
                          : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {htmlExportStatus.message}
                    </div>
                  )}
                </section>

                <section className={`${cardClass} p-6 space-y-5`}>
                  <div>
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                      Backup &amp; Pulihkan Data (JSON)
                    </h3>
                    <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5">
                      Unduh cadangan seluruh soal, token, data siswa, pengaturan, dan hasil ujian, atau pulihkan dari file JSON.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Download size={15} />
                      <span>Export Backup JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 hover:bg-emerald-500/10 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
                    >
                      <Upload size={15} />
                      <span>Import Backup JSON</span>
                    </button>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportJson}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(true)}
                      className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer sm:ml-auto"
                    >
                      <RotateCcw size={14} />
                      <span>Reset Data Bawaan</span>
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal Subject */}
      {editingSubject && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-emerald-500/15">
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                {editingSubject.id ? "Edit Mata Pelajaran" : "Tambah Mata Pelajaran"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Nama Mata Pelajaran</label>
                  <input
                    type="text"
                    required
                    value={editingSubject.nama}
                    onChange={(e) =>
                      setEditingSubject({ ...editingSubject, nama: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kelas</label>
                  <select
                    value={normalizeKelas(editingSubject.kelas)}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        kelas: e.target.value,
                      })
                    }
                    className={inputClass}
                  >
                    {STANDARD_CLASSES.map((kls) => (
                      <option key={kls} value={kls}>
                        {kls}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kode</label>
                  <input
                    type="text"
                    required
                    value={editingSubject.kode}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        kode: e.target.value.toUpperCase(),
                      })
                    }
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Deskripsi Singkat</label>
                <textarea
                  rows={2}
                  value={editingSubject.deskripsi}
                  onChange={(e) =>
                    setEditingSubject({ ...editingSubject, deskripsi: e.target.value })
                  }
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Durasi (Menit)</label>
                  <input
                    type="number"
                    min={5}
                    value={editingSubject.durasiMenit}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        durasiMenit: Number(e.target.value) || 45,
                      })
                    }
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">KKTP / KKM</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editingSubject.kktp}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        kktp: Number(e.target.value) || 75,
                      })
                    }
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Token Ujian</label>
                  <input
                    type="text"
                    value={editingSubject.token}
                    onChange={(e) =>
                      setEditingSubject({
                        ...editingSubject,
                        token: e.target.value.toUpperCase(),
                      })
                    }
                    className={`${inputClass} font-mono-tabular uppercase`}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingSubject.aktif}
                  onChange={(e) =>
                    setEditingSubject({ ...editingSubject, aktif: e.target.checked })
                  }
                  className="accent-emerald-600 w-4 h-4"
                />
                <span>Tampilkan di portal ujian siswa (Aktif)</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSubject(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan Mapel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Add/Edit Student */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-emerald-500/15">
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                {editingStudent.id ? "Edit Data Siswa" : "Tambah Siswa Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Siswa</label>
                <input
                  type="text"
                  required
                  value={editingStudent.nama}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, nama: e.target.value })
                  }
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Kelas</label>
                  <select
                    value={normalizeKelas(editingStudent.kelas)}
                    onChange={(e) =>
                      setEditingStudent({ ...editingStudent, kelas: e.target.value })
                    }
                    className={inputClass}
                  >
                    {STANDARD_CLASSES.map((kls) => (
                      <option key={kls} value={kls}>
                        {kls}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">No Absen</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingStudent.noAbsen}
                    onChange={(e) =>
                      setEditingStudent({
                        ...editingStudent,
                        noAbsen: Number(e.target.value) || 1,
                      })
                    }
                    className={`${inputClass} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Jenis Kelamin</label>
                  <select
                    value={inferStudentGender(editingStudent.nama, editingStudent.jenisKelamin)}
                    onChange={(e) =>
                      setEditingStudent({
                        ...editingStudent,
                        jenisKelamin: e.target.value === "P" ? "P" : "L",
                      })
                    }
                    className={inputClass}
                  >
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan Siswa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Bulk Import Students */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-emerald-500/15">
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                Impor Massal Data Siswa
              </h3>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
              Satu baris per siswa dengan format:{" "}
              <span className="font-mono-tabular font-semibold">Nama, Kelas, NoAbsen, L/P</span> (kolom L/P opsional).
            </p>
            <textarea
              rows={6}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"Budi Santoso, Kelas V, 13, L\nSari Dewi, Kelas VI, 23, P"}
              className={`${inputClass} font-mono-tabular`}
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleBulkImportStudents}
                className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Tambahkan Semua
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirm Reset */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Konfirmasi Reset Data Bawaan
            </h3>
            <p className="text-xs text-emerald-900/80 dark:text-emerald-100/80 leading-relaxed">
              Seluruh soal, siswa, token, dan pengaturan akan dikembalikan ke data bawaan awal. Unduh backup JSON terlebih dahulu bila diperlukan.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setSettingsDraft(DEFAULT_APP_DATA.settings);
                  setConfirmResetOpen(false);
                  showToast("Seluruh data direset ke bawaan awal.");
                }}
                className="min-h-[44px] px-5 py-2 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Ya, Reset Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
