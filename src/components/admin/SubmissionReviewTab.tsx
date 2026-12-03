import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Loader2,
  PenLine,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  Question,
  QuestionScoreDetail,
  StatusRemidial,
  StudentSubmission,
  SubjectConfig,
  TipeSoal,
} from "../../types/cbt";
import {
  getTipeSoalLabel,
  recalculateSubmission,
  requestAIEssayGrading,
} from "../../utils/grading";
import { normalizeKelas, STANDARD_CLASSES } from "../../utils/classAccess";
import {
  buildAllFinalGradeSummaries,
  isRemedialSubmission,
  resolveSubmissionRemedialStatus,
} from "../../utils/remedial";

interface SubmissionReviewTabProps {
  submissions: StudentSubmission[];
  questions: Question[];
  remedialQuestions?: Question[];
  subjects?: SubjectConfig[];
  webhookUrl?: string;
  onUpdateSubmission: (updated: StudentSubmission) => void;
  onDeleteSubmission: (id: string) => void;
  onSendToSheets?: (submission: StudentSubmission) => Promise<void>;
}

type ReviewSubView = "daftar" | "isian" | "remidial" | "rekap_final";

interface ConfirmDeleteState {
  ids: string[];
  isRemedial: boolean;
  namaSiswa: string;
  mataPelajaran: string;
  kelas: string;
  nilaiAwalBeforeRemedial?: number | null;
  kktp: number;
}

export function SubmissionReviewTab({
  submissions,
  questions,
  remedialQuestions = [],
  subjects = [],
  webhookUrl,
  onUpdateSubmission,
  onDeleteSubmission,
  onSendToSheets,
}: SubmissionReviewTabProps) {
  const [subView, setSubView] = useState<ReviewSubView>("daftar");
  const [filterSubject, setFilterSubject] = useState("ALL");
  const [filterClass, setFilterClass] = useState("ALL");
  const [filterJenis, setFilterJenis] = useState<"ALL" | "utama" | "remidial">("ALL");
  const [filterStatusRemidial, setFilterStatusRemidial] = useState<
    "ALL" | StatusRemidial
  >("ALL");
  const [filterIsianStatus, setFilterIsianStatus] = useState<"ALL" | "belum" | "sudah">("ALL");
  const [activeSub, setActiveSub] = useState<StudentSubmission | null>(null);
  const [modalTypeFilter, setModalTypeFilter] = useState<"all" | "isian" | "uraian">("all");
  const [draftDetails, setDraftDetails] = useState<QuestionScoreDetail[]>([]);
  const [regradingAI, setRegradingAI] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState("");
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);

  const hasWebhook = Boolean((webhookUrl || "").trim());

  const allQuestionPool = useMemo(
    () => [...questions, ...remedialQuestions],
    [questions, remedialQuestions]
  );

  const handleManualSync = async (sub: StudentSubmission) => {
    if (!onSendToSheets || syncingId) return;
    setSyncingId(sub.id);
    try {
      await onSendToSheets(sub);
    } finally {
      setSyncingId(null);
    }
  };

  const subjectNames = useMemo(() => {
    const names = new Set<string>();
    subjects.forEach((s) => names.add(s.nama));
    submissions.forEach((s) => names.add(s.mataPelajaran));
    return Array.from(names).sort();
  }, [subjects, submissions]);

  const submissionStatusMap = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof resolveSubmissionRemedialStatus>
    >();
    for (const sub of submissions) {
      map.set(sub.id, resolveSubmissionRemedialStatus(sub, submissions));
    }
    return map;
  }, [submissions]);

  const filtered = useMemo(() => {
    return submissions
      .filter((s) => {
        if (filterSubject !== "ALL" && s.mataPelajaran !== filterSubject) return false;
        if (filterClass !== "ALL" && normalizeKelas(s.kelas) !== filterClass) return false;
        const isRem = isRemedialSubmission(s);
        if (filterJenis === "utama" && isRem) return false;
        if (filterJenis === "remidial" && !isRem) return false;
        if (filterStatusRemidial !== "ALL") {
          const st = submissionStatusMap.get(s.id)?.status;
          if (st !== filterStatusRemidial) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.waktuSelesai).getTime() - new Date(a.waktuSelesai).getTime()
      );
  }, [
    submissions,
    filterSubject,
    filterClass,
    filterJenis,
    filterStatusRemidial,
    submissionStatusMap,
  ]);

  const allFinalSummaries = useMemo(
    () => buildAllFinalGradeSummaries(submissions, subjects),
    [submissions, subjects]
  );

  const filteredFinalSummaries = useMemo(() => {
    return allFinalSummaries.filter((item) => {
      if (filterSubject !== "ALL" && item.mataPelajaran !== filterSubject) return false;
      if (filterClass !== "ALL" && normalizeKelas(item.kelas) !== filterClass) return false;
      if (
        filterStatusRemidial !== "ALL" &&
        item.statusRemidial !== filterStatusRemidial
      ) {
        return false;
      }
      return true;
    });
  }, [allFinalSummaries, filterSubject, filterClass, filterStatusRemidial]);

  const remedialSubmissions = useMemo(() => {
    return submissions
      .filter((s) => {
        if (!isRemedialSubmission(s)) return false;
        if (filterSubject !== "ALL" && s.mataPelajaran !== filterSubject) return false;
        if (filterClass !== "ALL" && normalizeKelas(s.kelas) !== filterClass) return false;
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.waktuSelesai).getTime() - new Date(a.waktuSelesai).getTime()
      );
  }, [submissions, filterSubject, filterClass]);

  const studentsNeedingRemedial = useMemo(() => {
    return allFinalSummaries.filter((item) => {
      if (item.statusRemidial !== "perlu_remidial") return false;
      if (filterSubject !== "ALL" && item.mataPelajaran !== filterSubject) return false;
      if (filterClass !== "ALL" && normalizeKelas(item.kelas) !== filterClass) return false;
      return true;
    });
  }, [allFinalSummaries, filterSubject, filterClass]);

  const isIsianReviewedByTeacher = (sub: StudentSubmission) =>
    Boolean(
      sub.sudahDitinjauGuru ||
        sub.detailJawaban.some(
          (d) => d.tipeSoal === TipeSoal.ISIAN_SINGKAT && d.dinilaiOleh === "guru"
        )
    );

  const allIsianSubmissions = useMemo(() => {
    return submissions
      .filter((s) => s.detailJawaban.some((d) => d.tipeSoal === TipeSoal.ISIAN_SINGKAT))
      .sort(
        (a, b) =>
          new Date(b.waktuSelesai).getTime() - new Date(a.waktuSelesai).getTime()
      );
  }, [submissions]);

  const filteredIsianSubmissions = useMemo(() => {
    return allIsianSubmissions.filter((s) => {
      if (filterSubject !== "ALL" && s.mataPelajaran !== filterSubject) return false;
      if (filterClass !== "ALL" && normalizeKelas(s.kelas) !== filterClass) return false;
      const isRem = isRemedialSubmission(s);
      if (filterJenis === "utama" && isRem) return false;
      if (filterJenis === "remidial" && !isRem) return false;
      const reviewed = isIsianReviewedByTeacher(s);
      if (filterIsianStatus === "belum" && reviewed) return false;
      if (filterIsianStatus === "sudah" && !reviewed) return false;
      return true;
    });
  }, [allIsianSubmissions, filterSubject, filterClass, filterJenis, filterIsianStatus]);

  const pendingIsianCount = useMemo(
    () => allIsianSubmissions.filter((s) => !isIsianReviewedByTeacher(s)).length,
    [allIsianSubmissions]
  );

  const remedialStats = useMemo(() => {
    let tuntas = 0;
    let perlu = 0;
    let sudah = 0;
    let pendingRemReview = 0;
    for (const item of allFinalSummaries) {
      if (item.statusRemidial === "tuntas") tuntas += 1;
      else if (item.statusRemidial === "perlu_remidial") perlu += 1;
      else sudah += 1;
      if (item.remedialNeedsTeacherReview) pendingRemReview += 1;
    }
    return {
      total: allFinalSummaries.length,
      tuntas,
      perlu,
      sudah,
      pendingRemReview,
    };
  }, [allFinalSummaries]);

  const openInspect = (
    sub: StudentSubmission,
    focus: "all" | "isian" | "uraian" = "all"
  ) => {
    setActiveSub(sub);
    setModalTypeFilter(focus);
    setDraftDetails(structuredClone(sub.detailJawaban));
    setAiStatusMsg("");
  };

  const requestDeleteSubmission = (sub: StudentSubmission) => {
    const isRem = isRemedialSubmission(sub);
    const matchedSummary = allFinalSummaries.find(
      (item) =>
        item.mataPelajaran === sub.mataPelajaran &&
        normalizeKelas(item.kelas) === normalizeKelas(sub.kelas) &&
        (item.studentId === sub.studentId ||
          item.namaSiswa.trim().toLowerCase() === sub.namaSiswa.trim().toLowerCase())
    );
    setConfirmDelete({
      ids: [sub.id],
      isRemedial: isRem,
      namaSiswa: sub.namaSiswa,
      mataPelajaran: sub.mataPelajaran,
      kelas: normalizeKelas(sub.kelas),
      nilaiAwalBeforeRemedial: matchedSummary?.nilaiAwal ?? null,
      kktp: sub.kktp,
    });
  };

  const requestDeleteRemedialForSummary = (
    item: (typeof allFinalSummaries)[number]
  ) => {
    const matchingRemedialIds = submissions
      .filter(
        (s) =>
          isRemedialSubmission(s) &&
          s.mataPelajaran === item.mataPelajaran &&
          normalizeKelas(s.kelas) === normalizeKelas(item.kelas) &&
          (s.studentId === item.studentId ||
            s.namaSiswa.trim().toLowerCase() === item.namaSiswa.trim().toLowerCase())
      )
      .map((s) => s.id);

    if (matchingRemedialIds.length === 0 && item.latestRemedialSubmission) {
      matchingRemedialIds.push(item.latestRemedialSubmission.id);
    }
    if (matchingRemedialIds.length === 0) return;

    setConfirmDelete({
      ids: matchingRemedialIds,
      isRemedial: true,
      namaSiswa: item.namaSiswa,
      mataPelajaran: item.mataPelajaran,
      kelas: normalizeKelas(item.kelas),
      nilaiAwalBeforeRemedial: item.nilaiAwal,
      kktp: item.kktp,
    });
  };

  const handleConfirmDelete = () => {
    if (!confirmDelete) return;
    const idsToRemove = confirmDelete.ids;
    idsToRemove.forEach((id) => onDeleteSubmission(id));
    if (activeSub && idsToRemove.includes(activeSub.id)) {
      setActiveSub(null);
    }
    setConfirmDelete(null);
  };

  const handleScoreChange = (questionId: string, val: number, max: number) => {
    const clamped = Math.max(0, Math.min(max, val));
    setDraftDetails((prev) =>
      prev.map((d) =>
        d.questionId === questionId
          ? {
              ...d,
              skorDiperoleh: clamped,
              benar: max > 0 ? clamped / max >= 0.75 : false,
              dinilaiOleh: "guru",
            }
          : d
      )
    );
  };

  const handleTeacherNoteChange = (questionId: string, note: string) => {
    setDraftDetails((prev) =>
      prev.map((d) => (d.questionId === questionId ? { ...d, catatanGuru: note } : d))
    );
  };

  const handleRegradeWithAI = async () => {
    if (!activeSub) return;
    const essayDetails = draftDetails.filter((d) => d.tipeSoal === TipeSoal.URAIAN);
    if (essayDetails.length === 0) return;

    const essayQuestions: Question[] = [];
    const answersMap: Record<string, string | string[]> = {};

    for (const d of essayDetails) {
      const q = allQuestionPool.find((item) => item.id === d.questionId);
      if (q) {
        essayQuestions.push(q);
        answersMap[q.id] = d.jawabanSiswa;
      }
    }

    if (essayQuestions.length === 0) {
      setAiStatusMsg("Data soal uraian asli tidak ditemukan di bank soal.");
      return;
    }

    setRegradingAI(true);
    setAiStatusMsg("");
    const { results, aiError } = await requestAIEssayGrading(essayQuestions, answersMap);
    setRegradingAI(false);

    if (aiError) {
      setAiStatusMsg(aiError);
    }

    setDraftDetails((prev) =>
      prev.map((d) => {
        const res = results[d.questionId];
        if (!res) return d;
        const max = d.bobotMaksimal;
        const skor = Math.max(0, Math.min(max, res.skor));
        return {
          ...d,
          skorDiperoleh: skor,
          benar: max > 0 ? skor / max >= 0.75 : false,
          dinilaiOleh: "ai",
          catatanAI: res.catatanAI,
          statusKualitas: res.statusKualitas,
        };
      })
    );

    if (!aiError) {
      setAiStatusMsg("AI Auto-Grading selesai memperbarui rekomendasi nilai uraian.");
    }
  };

  const handleSaveReview = () => {
    if (!activeSub) return;
    const recalculated = recalculateSubmission(
      { ...activeSub, sudahDitinjauGuru: true, perluTinjauanGuru: false },
      draftDetails
    );
    onUpdateSubmission({
      ...recalculated,
      sudahDitinjauGuru: true,
      perluTinjauanGuru: false,
    });
    setActiveSub(null);
  };

  const exportCsv = () => {
    const header = [
      "Nama Siswa",
      "Kelas",
      "No Absen",
      "Mata Pelajaran",
      "Jenis Asesmen",
      "Percobaan Ke",
      "Skor Asli",
      "Nilai Final",
      "Poin",
      "KKM",
      "Status Remidial",
      "TP Tuntas",
      "TP Perlu Bimbingan",
      "Pelanggaran",
      "Auto Submit Pelanggaran",
      "Waktu Selesai",
    ];
    const rows = filtered.map((s) => {
      const remInfo = submissionStatusMap.get(s.id);
      const tpOk = s.analisisTP
        .filter((t) => t.tercapai)
        .map((t) => `${t.kodeTP} (${t.persentase}%)`)
        .join("; ");
      const tpBad = s.analisisTP
        .filter((t) => !t.tercapai)
        .map((t) => `${t.kodeTP} (${t.persentase}%)`)
        .join("; ");

      return [
        `"${s.namaSiswa.replace(/"/g, '""')}"`,
        `"${s.kelas}"`,
        s.noAbsen,
        `"${s.mataPelajaran}"`,
        isRemedialSubmission(s) ? "Remidial (5 Soal)" : "Ujian Utama",
        s.attemptNumber || 1,
        remInfo?.skorAsli ?? s.skorAkhir,
        remInfo?.nilaiFinal ?? s.skorAkhir,
        `${s.totalPoinDiperoleh}/${s.totalPoinMaksimal}`,
        s.kktp,
        `"${remInfo?.label || (s.tuntas ? "Tuntas" : "Perlu Remidial")}"`,
        `"${tpOk.replace(/"/g, '""')}"`,
        `"${tpBad.replace(/"/g, '""')}"`,
        s.jumlahPelanggaran || 0,
        s.autoSubmitPelanggaran ? "Ya (3x Pelanggaran)" : "Tidak",
        `"${new Date(s.waktuSelesai).toLocaleString("id-ID")}"`,
      ];
    });
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rekap-nilai-cbt-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportFinalSummaryCsv = () => {
    const header = [
      "Nama Siswa",
      "Kelas",
      "No Absen",
      "Mata Pelajaran",
      "KKM",
      "Nilai Awal",
      "Skor Remidial (5 Soal)",
      "Nilai Final",
      "Status Remidial",
      "TP Tuntas",
      "TP Perlu Bimbingan",
      "Koreksi Remidial Guru",
    ];
    const rows = filteredFinalSummaries.map((item) => {
      const tpOk = item.tpTercapai
        .map((t) => `${t.kodeTP} (${t.persentase}%)`)
        .join("; ");
      const tpBad = item.tpBelumTercapai
        .map((t) => `${t.kodeTP} (${t.persentase}%)`)
        .join("; ");
      return [
        `"${item.namaSiswa.replace(/"/g, '""')}"`,
        `"${item.kelas}"`,
        item.noAbsen,
        `"${item.mataPelajaran}"`,
        item.kktp,
        item.nilaiAwal ?? "-",
        item.skorRemidialAsli ?? "-",
        item.nilaiFinal,
        `"${item.statusLabel}"`,
        `"${tpOk.replace(/"/g, '""')}"`,
        `"${tpBad.replace(/"/g, '""')}"`,
        item.latestRemedialSubmission
          ? item.remedialReviewedByTeacher
            ? "Sudah Dikoreksi Guru"
            : "Menunggu Koreksi Guru"
          : "-",
      ];
    });
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rekap-nilai-final-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusPill = (status: StatusRemidial, kktp?: number) => {
    if (status === "sudah_remidial") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold">
          <CheckCircle2 size={12} />
          Sudah Remidial {kktp ? `(KKM ${kktp})` : "(KKM)"}
        </span>
      );
    }
    if (status === "perlu_remidial") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-[11px] font-bold">
          <AlertTriangle size={12} />
          Perlu Remidial
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
        <Award size={12} />
        Tuntas
      </span>
    );
  };

  const renderTpPills = (sub: StudentSubmission) => {
    const tpOk = sub.analisisTP.filter((t) => t.tercapai);
    const tpBad = sub.analisisTP.filter((t) => !t.tercapai);

    return (
      <div className="space-y-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-bold text-emerald-700 dark:text-emerald-300">
            Tuntas ({tpOk.length}):
          </span>
          {tpOk.length === 0 ? (
            <span className="text-emerald-800/55 dark:text-emerald-200/55">-</span>
          ) : (
            tpOk.slice(0, 4).map((t) => (
              <span
                key={t.kodeTP}
                title={`${t.kodeTP}: ${t.deskripsiTP} (${t.persentase}%)`}
                className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 font-mono-tabular font-semibold"
              >
                {t.kodeTP} ({t.persentase}%)
              </span>
            ))
          )}
          {tpOk.length > 4 && (
            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
              +{tpOk.length - 4}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="font-bold text-amber-700 dark:text-amber-300">
            Perlu Bimbingan ({tpBad.length}):
          </span>
          {tpBad.length === 0 ? (
            <span className="text-emerald-700/70 dark:text-emerald-300/70">Semua TP Tuntas</span>
          ) : (
            tpBad.slice(0, 4).map((t) => (
              <span
                key={t.kodeTP}
                title={`${t.kodeTP}: ${t.deskripsiTP} (${t.persentase}%)`}
                className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-900 dark:text-amber-200 font-mono-tabular font-semibold"
              >
                {t.kodeTP} ({t.persentase}%)
              </span>
            ))
          )}
          {tpBad.length > 4 && (
            <span className="text-amber-700 dark:text-amber-300 font-semibold">
              +{tpBad.length - 4}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
            Nilai Final, Analisis TP &amp; Koreksi Remidial
          </h2>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Pantau TP yang tuntas dan perlu bimbingan, status remidial siswa, koreksi 5 soal remidial maupun uraian, dan rekap Nilai Final (otomatis KKM setelah remidial).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subView === "rekap_final" ? (
            <button
              type="button"
              onClick={exportFinalSummaryCsv}
              disabled={filteredFinalSummaries.length === 0}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-40 cursor-pointer"
            >
              <Download size={15} />
              <span>Unduh CSV Nilai Final</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 disabled:opacity-40 cursor-pointer"
            >
              <Download size={15} />
              <span>Unduh Rekap CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan KPI Remidial & Nilai Final */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="liquid-glass rounded-3xl p-4">
          <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
            Total Data Nilai Final
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
            {remedialStats.total}
          </div>
        </div>
        <div className="liquid-glass rounded-3xl p-4">
          <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
            Tuntas Langsung
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
            {remedialStats.tuntas}
          </div>
        </div>
        <div className="liquid-glass rounded-3xl p-4">
          <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
            Sudah Remidial (Nilai KKM)
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
            {remedialStats.sudah}
          </div>
        </div>
        <div className="liquid-glass rounded-3xl p-4">
          <div className="text-xs text-amber-800/80 dark:text-amber-200/80">
            Perlu Remidial (Belum KKM)
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700 dark:text-amber-300">
            {remedialStats.perlu}
          </div>
        </div>
      </div>

      {/* Sub-View Switcher + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1.5 rounded-2xl bg-emerald-950/6 dark:bg-emerald-950/50 border border-emerald-600/15 gap-1">
          <button
            type="button"
            onClick={() => setSubView("daftar")}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              subView === "daftar"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
            }`}
          >
            Semua Hasil &amp; Analisis TP ({submissions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("isian")}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              subView === "isian"
                ? "bg-sky-600 text-white shadow-sm"
                : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
            }`}
          >
            <PenLine size={13} />
            <span>Koreksi Jawaban Isian ({allIsianSubmissions.length})</span>
            {pendingIsianCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-mono-tabular font-bold">
                {pendingIsianCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubView("remidial")}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              subView === "remidial"
                ? "bg-amber-600 text-white shadow-sm"
                : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
            }`}
          >
            <RefreshCw size={13} />
            <span>
              Remidial &amp; Koreksi 5 Soal ({remedialSubmissions.length})
            </span>
            {remedialStats.pendingRemReview > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-mono-tabular font-bold">
                {remedialStats.pendingRemReview}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubView("rekap_final")}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              subView === "rekap_final"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
            }`}
          >
            <FileSpreadsheet size={13} />
            <span>Rekap Nilai Final ({allFinalSummaries.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50"
          >
            <option value="ALL">Semua Mata Pelajaran</option>
            {subjectNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50"
          >
            <option value="ALL">Semua Kelas</option>
            {STANDARD_CLASSES.map((kls) => (
              <option key={kls} value={kls}>
                {kls}
              </option>
            ))}
          </select>

          {(subView === "daftar" || subView === "isian") && (
            <select
              value={filterJenis}
              onChange={(e) =>
                setFilterJenis(e.target.value as "ALL" | "utama" | "remidial")
              }
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50"
            >
              <option value="ALL">Semua Jenis Asesmen</option>
              <option value="utama">Ujian Utama</option>
              <option value="remidial">Remidial (5 Soal)</option>
            </select>
          )}

          {subView === "isian" && (
            <select
              value={filterIsianStatus}
              onChange={(e) =>
                setFilterIsianStatus(e.target.value as "ALL" | "belum" | "sudah")
              }
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50"
            >
              <option value="ALL">Semua Status Koreksi</option>
              <option value="belum">Belum Dikoreksi Guru</option>
              <option value="sudah">Sudah Dikoreksi Guru</option>
            </select>
          )}

          {(subView === "daftar" || subView === "rekap_final") && (
            <select
              value={filterStatusRemidial}
              onChange={(e) =>
                setFilterStatusRemidial(e.target.value as "ALL" | StatusRemidial)
              }
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50"
            >
              <option value="ALL">Semua Status Remidial</option>
              <option value="tuntas">Tuntas</option>
              <option value="perlu_remidial">Perlu Remidial</option>
              <option value="sudah_remidial">Sudah Remidial (KKM)</option>
            </select>
          )}
        </div>
      </div>

      {/* VIEW 1: SEMUA HASIL & ANALISIS TP */}
      {subView === "daftar" &&
        (filtered.length === 0 ? (
          <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
              Belum ada data pengumpulan ujian siswa yang sesuai filter.
            </p>
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
              Hasil ujian utama maupun remidial 5 soal akan muncul di daftar ini beserta analisis TP tuntas, TP perlu bimbingan, dan Nilai Final.
            </p>
          </div>
        ) : (
          <div className="liquid-glass rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-emerald-500/15 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    <th className="py-3.5 px-4 font-semibold">Siswa &amp; Mapel</th>
                    <th className="py-3.5 px-4 font-semibold">
                      TP Tuntas &amp; Perlu Bimbingan
                    </th>
                    <th className="py-3.5 px-4 font-semibold text-right">
                      Skor &amp; Nilai Final
                    </th>
                    <th className="py-3.5 px-4 font-semibold">
                      Status Remidial &amp; Koreksi
                    </th>
                    <th className="py-3.5 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-500/10">
                  {filtered.map((sub) => {
                    const isRem = isRemedialSubmission(sub);
                    const remInfo = submissionStatusMap.get(sub.id);
                    const nilaiFinal = remInfo?.nilaiFinal ?? sub.skorAkhir;
                    const skorAsli = remInfo?.skorAsli ?? sub.skorAkhir;

                    return (
                      <tr key={sub.id} className="hover:bg-emerald-500/5 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                            {sub.namaSiswa}
                          </div>
                          <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 font-mono-tabular">
                            {sub.kelas} · Absen {sub.noAbsen}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-medium text-emerald-950 dark:text-emerald-100">
                              {sub.mataPelajaran}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                isRem
                                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                  : "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200"
                              }`}
                            >
                              {isRem
                                ? "Remidial 5 Soal"
                                : `Ujian #${sub.attemptNumber || 1}`}
                            </span>
                          </div>
                          <div className="text-[11px] text-emerald-800/60 dark:text-emerald-200/60 mt-0.5">
                            {new Date(sub.waktuSelesai).toLocaleString("id-ID")} · KKM {sub.kktp}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 max-w-xs">{renderTpPills(sub)}</td>

                        <td className="py-3.5 px-4 text-right font-mono-tabular whitespace-nowrap">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800/60 dark:text-emerald-200/60">
                            Nilai Final
                          </div>
                          <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                            {nilaiFinal}
                          </div>
                          {(isRem || nilaiFinal !== skorAsli) && (
                            <div className="text-[11px] text-emerald-800/75 dark:text-emerald-200/75">
                              {isRem
                                ? `Skor 5 Soal: ${skorAsli}`
                                : `Skor Asli: ${skorAsli}`}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-xs space-y-1.5">
                          <div>
                            {remInfo &&
                              renderStatusPill(remInfo.status, sub.kktp)}
                          </div>
                          <div>
                            {sub.sudahDitinjauGuru ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                <UserCheck size={13} />
                                {isRem ? "Remidial Dikoreksi Guru" : "Disahkan Guru"}
                              </span>
                            ) : isRem ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                <AlertCircle size={13} />
                                Perlu Koreksi 5 Soal Guru
                              </span>
                            ) : sub.perluTinjauanGuru ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                <Sparkles size={13} />
                                Rekomendasi AI (Perlu Tinjau)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 size={13} />
                                Otomatis Sistem
                              </span>
                            )}
                          </div>
                          {(sub.autoSubmitPelanggaran || (sub.jumlahPelanggaran || 0) > 0) && (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/12 border border-red-500/30 text-red-700 dark:text-red-300 font-semibold">
                                <ShieldAlert size={12} />
                                {sub.autoSubmitPelanggaran
                                  ? `Auto-Submit (${sub.jumlahPelanggaran || 3}/3)`
                                  : `${sub.jumlahPelanggaran || 0}/3 Pelanggaran`}
                              </span>
                            </div>
                          )}
                          {sub.sheetsSyncStatus && (
                            <div>
                              {sub.sheetsSyncStatus === "sent" ? (
                                <span
                                  title={sub.sheetsSyncMessage || "Terkirim ke Google Sheets"}
                                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"
                                >
                                  <CheckCircle2 size={12} />
                                  Sheets: Terkirim
                                </span>
                              ) : sub.sheetsSyncStatus === "pending" ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                  <Loader2 size={12} className="animate-spin" />
                                  Sheets: Mengirim...
                                </span>
                              ) : (
                                <span
                                  title={sub.sheetsSyncMessage || "Gagal kirim ke Google Sheets"}
                                  className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400"
                                >
                                  <AlertCircle size={12} />
                                  Sheets: Gagal
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {hasWebhook && onSendToSheets && (
                              <button
                                type="button"
                                onClick={() => void handleManualSync(sub)}
                                disabled={syncingId === sub.id}
                                title="Kirim data hasil ujian ini ke Google Sheets"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg liquid-glass hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {syncingId === sub.id ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Send size={13} />
                                )}
                                <span>
                                  {sub.sheetsSyncStatus === "sent"
                                    ? "Kirim Ulang"
                                    : "Sheets"}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openInspect(sub)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <Eye size={13} />
                              <span>{isRem ? "Koreksi 5 Soal" : "Tinjau & Koreksi"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteSubmission(sub)}
                              className={`inline-flex items-center gap-1 p-1.5 rounded-lg text-red-600 hover:bg-red-500/10 cursor-pointer ${
                                isRem ? "px-2 text-xs font-semibold" : ""
                              }`}
                              title={
                                isRem
                                  ? "Hapus Riwayat Remidial (Nilai Final kembali ke nilai sebelum remidial)"
                                  : "Hapus Data Pengumpulan"
                              }
                            >
                              <Trash2 size={14} />
                              {isRem && <span>Hapus Remidial</span>}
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
        ))}

      {/* VIEW 1B: MENU KOREKSI JAWABAN ISIAN SINGKAT */}
      {subView === "isian" && (
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Menu Koreksi Jawaban Isian Singkat
            </h3>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
              Periksa jawaban isian singkat siswa (misalnya variasi ejaan, satuan, atau sinonim yang valid), sesuaikan skor per butir, dan sahkan Nilai Final agar langsung tampil di akun siswa.
            </p>
          </div>

          {filteredIsianSubmissions.length === 0 ? (
            <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                Belum ada pengumpulan ujian dengan soal Isian Singkat pada filter ini.
              </p>
            </div>
          ) : (
            <div className="liquid-glass rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-emerald-500/15 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                      <th className="py-3.5 px-4 font-semibold">Siswa &amp; Mapel</th>
                      <th className="py-3.5 px-4 font-semibold">
                        Ringkasan Jawaban Isian Singkat
                      </th>
                      <th className="py-3.5 px-4 font-semibold text-right">
                        Nilai Final
                      </th>
                      <th className="py-3.5 px-4 font-semibold">Status Koreksi</th>
                      <th className="py-3.5 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-500/10">
                    {filteredIsianSubmissions.map((sub) => {
                      const isRem = isRemedialSubmission(sub);
                      const remInfo = submissionStatusMap.get(sub.id);
                      const isianItems = sub.detailJawaban.filter(
                        (d) => d.tipeSoal === TipeSoal.ISIAN_SINGKAT
                      );
                      const reviewed = isIsianReviewedByTeacher(sub);
                      const isianPts = isianItems.reduce((a, b) => a + b.skorDiperoleh, 0);
                      const isianMax = isianItems.reduce((a, b) => a + b.bobotMaksimal, 0);

                      return (
                        <tr key={sub.id} className="hover:bg-emerald-500/5 transition-colors">
                          <td className="py-3.5 px-4 align-top">
                            <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                              {sub.namaSiswa}
                            </div>
                            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 font-mono-tabular">
                              {sub.kelas} · Absen {sub.noAbsen}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-medium text-emerald-950 dark:text-emerald-100">
                                {sub.mataPelajaran}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  isRem
                                    ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                    : "bg-sky-500/15 text-sky-800 dark:text-sky-200"
                                }`}
                              >
                                {isRem ? "Remidial 5 Soal" : `Ujian #${sub.attemptNumber || 1}`}
                              </span>
                            </div>
                            <div className="text-[11px] text-emerald-800/60 dark:text-emerald-200/60 mt-0.5 font-mono-tabular">
                              {isianItems.length} Soal Isian · Poin Isian: {isianPts}/{isianMax}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 max-w-md align-top">
                            <div className="space-y-1.5">
                              {isianItems.slice(0, 3).map((d, i) => {
                                const q = allQuestionPool.find((item) => item.id === d.questionId);
                                const kunci = q
                                  ? Array.isArray(q.kunciJawaban)
                                    ? q.kunciJawaban.join(" | ")
                                    : q.kunciJawaban
                                  : "-";
                                const ansText = Array.isArray(d.jawabanSiswa)
                                  ? d.jawabanSiswa.join(", ")
                                  : d.jawabanSiswa;
                                return (
                                  <div
                                    key={d.questionId}
                                    className="rounded-lg bg-emerald-950/4 dark:bg-emerald-900/30 border border-emerald-500/15 px-2.5 py-1.5 text-xs"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[11px]">
                                      <span className="font-bold font-mono-tabular text-emerald-800 dark:text-emerald-200">
                                        Isian #{i + 1} ({d.kodeTP})
                                      </span>
                                      <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                                        {d.skorDiperoleh}/{d.bobotMaksimal} Poin
                                        {d.dinilaiOleh === "guru" ? " · Guru" : ""}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 text-emerald-950 dark:text-emerald-50 whitespace-pre-wrap break-words">
                                      <span className="opacity-70">Jawab: </span>
                                      <span className="font-medium">
                                        {ansText?.trim() ? ansText : "(Kosong)"}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70 truncate">
                                      Kunci: {kunci}
                                    </div>
                                  </div>
                                );
                              })}
                              {isianItems.length > 3 && (
                                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                                  +{isianItems.length - 3} jawaban isian lainnya (klik Koreksi Isian)
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-right font-mono-tabular whitespace-nowrap align-top">
                            <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                              {remInfo?.nilaiFinal ?? sub.skorAkhir}
                            </div>
                            <div className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65">
                              KKM {sub.kktp}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-xs align-top space-y-1">
                            {reviewed ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                <UserCheck size={14} />
                                Sudah Dikoreksi Guru
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300">
                                <PenLine size={13} />
                                Otomatis Sistem (Siap Koreksi)
                              </span>
                            )}
                            <div>{remInfo && renderStatusPill(remInfo.status, sub.kktp)}</div>
                          </td>

                          <td className="py-3.5 px-4 text-right align-top">
                            <button
                              type="button"
                              onClick={() => openInspect(sub, "isian")}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <PenLine size={13} />
                              <span>Koreksi Isian</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: REMIDIAL (5 SOAL) & DAFTAR SISWA PERLU REMIDIAL */}
      {subView === "remidial" && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                Daftar Pengumpulan Asesmen Remidial (5 Soal)
              </h3>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Klik &ldquo;Koreksi 5 Soal&rdquo; untuk memeriksa dan memberi nilai/catatan pada seluruh 5 jawaban remidial siswa. Siswa yang sudah melaksanakan remidial otomatis mendapatkan Nilai Final = KKM.
              </p>
            </div>

            {remedialSubmissions.length === 0 ? (
              <div className="liquid-glass rounded-3xl p-8 text-center text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Belum ada siswa yang mengumpulkan asesmen remidial pada filter ini.
              </div>
            ) : (
              <div className="liquid-glass rounded-3xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-emerald-500/15 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                        <th className="py-3 px-4 font-semibold">Siswa</th>
                        <th className="py-3 px-4 font-semibold">Mata Pelajaran</th>
                        <th className="py-3 px-4 font-semibold text-right">
                          Skor 5 Soal
                        </th>
                        <th className="py-3 px-4 font-semibold text-right">
                          Nilai Final (KKM)
                        </th>
                        <th className="py-3 px-4 font-semibold">Status Koreksi Guru</th>
                        <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-500/10">
                      {remedialSubmissions.map((sub) => {
                        const remInfo = submissionStatusMap.get(sub.id);
                        return (
                          <tr key={sub.id} className="hover:bg-emerald-500/5">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                                {sub.namaSiswa}
                              </div>
                              <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 font-mono-tabular">
                                {sub.kelas} · Absen {sub.noAbsen}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-medium text-emerald-950 dark:text-emerald-50">
                                {sub.mataPelajaran}
                              </div>
                              <div className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65">
                                {new Date(sub.waktuSelesai).toLocaleString("id-ID")}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular">
                              <div className="font-bold text-emerald-950 dark:text-emerald-50">
                                {remInfo?.skorAsli ?? sub.skorAsli ?? sub.skorAkhir}
                              </div>
                              <div className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65">
                                {sub.totalPoinDiperoleh}/{sub.totalPoinMaksimal} Poin
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular">
                              <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                                {remInfo?.nilaiFinal ?? sub.kktp}
                              </div>
                              <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                                Otomatis KKM {sub.kktp}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs">
                              {sub.sudahDitinjauGuru ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                                  <UserCheck size={14} />
                                  Sudah Dikoreksi Guru
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                  <AlertCircle size={14} />
                                  Menunggu Koreksi Guru
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openInspect(sub)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                                >
                                  <Eye size={13} />
                                  <span>Koreksi 5 Soal</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteSubmission(sub)}
                                  title="Hapus riwayat remidial (Nilai Final kembali ke nilai sebelum remidial)"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                  <span>Hapus Remidial</span>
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
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-amber-950 dark:text-amber-100">
                Siswa Belum Mencapai KKM (Status: Perlu Remidial)
              </h3>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                Daftar siswa yang nilai ujian utamanya di bawah KKM dan belum mengerjakan asesmen remidial, beserta TP yang perlu bimbingan.
              </p>
            </div>

            {studentsNeedingRemedial.length === 0 ? (
              <div className="liquid-glass rounded-3xl p-8 text-center text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                Tidak ada siswa dengan status Perlu Remidial pada filter ini.
              </div>
            ) : (
              <div className="liquid-glass rounded-3xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-emerald-500/15 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                        <th className="py-3 px-4 font-semibold">Siswa</th>
                        <th className="py-3 px-4 font-semibold">Mata Pelajaran</th>
                        <th className="py-3 px-4 font-semibold text-right">
                          Nilai Awal / KKM
                        </th>
                        <th className="py-3 px-4 font-semibold">TP Perlu Bimbingan</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-500/10">
                      {studentsNeedingRemedial.map((item) => (
                        <tr key={item.key} className="hover:bg-emerald-500/5">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                              {item.namaSiswa}
                            </div>
                            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 font-mono-tabular">
                              {item.kelas} · Absen {item.noAbsen}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium text-emerald-950 dark:text-emerald-50">
                            {item.mataPelajaran}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular">
                            <span className="font-bold text-amber-700 dark:text-amber-300">
                              {item.nilaiAwal ?? "-"}
                            </span>
                            <span className="text-xs text-emerald-800/65 dark:text-emerald-200/65">
                              {" "}
                              / KKM {item.kktp}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {item.tpBelumTercapai.length === 0 ? (
                              <span className="text-emerald-800/60 dark:text-emerald-200/60">
                                -
                              </span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {item.tpBelumTercapai.map((tp) => (
                                  <span
                                    key={tp.kodeTP}
                                    title={tp.deskripsiTP}
                                    className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-900 dark:text-amber-200 font-mono-tabular font-semibold"
                                  >
                                    {tp.kodeTP} ({tp.persentase}%)
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {renderStatusPill(item.statusRemidial, item.kktp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 3: REKAP NILAI FINAL PER SISWA & MAPEL */}
      {subView === "rekap_final" &&
        (filteredFinalSummaries.length === 0 ? (
          <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
              Belum ada data Rekap Nilai Final pada filter ini.
            </p>
          </div>
        ) : (
          <div className="liquid-glass rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-emerald-500/15 text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    <th className="py-3.5 px-4 font-semibold">Siswa</th>
                    <th className="py-3.5 px-4 font-semibold">Mata Pelajaran</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Nilai Awal</th>
                    <th className="py-3.5 px-4 font-semibold text-right">
                      Skor Remidial
                    </th>
                    <th className="py-3.5 px-4 font-semibold text-right">
                      Nilai Final
                    </th>
                    <th className="py-3.5 px-4 font-semibold">
                      TP Tuntas &amp; Perlu Bimbingan
                    </th>
                    <th className="py-3.5 px-4 font-semibold">Status Remidial</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-500/10">
                  {filteredFinalSummaries.map((item) => {
                    const targetInspectSub =
                      item.latestRemedialSubmission || item.bestMainSubmission;
                    return (
                      <tr key={item.key} className="hover:bg-emerald-500/5">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                            {item.namaSiswa}
                          </div>
                          <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 font-mono-tabular">
                            {item.kelas} · Absen {item.noAbsen}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-emerald-950 dark:text-emerald-50">
                            {item.mataPelajaran}
                          </div>
                          <div className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65 font-mono-tabular">
                            KKM {item.kktp}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular text-emerald-900 dark:text-emerald-100">
                          {item.nilaiAwal ?? "-"}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular">
                          {item.skorRemidialAsli !== null ? (
                            <div>
                              <span className="font-semibold text-emerald-950 dark:text-emerald-50">
                                {item.skorRemidialAsli}
                              </span>
                              <div className="text-[10px] text-emerald-800/65 dark:text-emerald-200/65">
                                {item.remedialReviewedByTeacher
                                  ? "Dikoreksi"
                                  : "Perlu Koreksi"}
                              </div>
                            </div>
                          ) : (
                            <span className="text-emerald-800/45 dark:text-emerald-200/45">
                              -
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-tabular">
                          <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                            {item.nilaiFinal}
                          </div>
                          {item.statusRemidial === "sudah_remidial" && (
                            <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Otomatis KKM
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="space-y-1 text-[11px]">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                Tuntas:
                              </span>
                              {item.tpTercapai.length === 0 ? (
                                <span className="opacity-60">-</span>
                              ) : (
                                item.tpTercapai.slice(0, 3).map((t) => (
                                  <span
                                    key={t.kodeTP}
                                    title={t.deskripsiTP}
                                    className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 font-mono-tabular font-semibold"
                                  >
                                    {t.kodeTP}
                                  </span>
                                ))
                              )}
                              {item.tpTercapai.length > 3 && (
                                <span>+{item.tpTercapai.length - 3}</span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="font-bold text-amber-700 dark:text-amber-300">
                                Bimbingan:
                              </span>
                              {item.tpBelumTercapai.length === 0 ? (
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  Tidak ada
                                </span>
                              ) : (
                                item.tpBelumTercapai.slice(0, 3).map((t) => (
                                  <span
                                    key={t.kodeTP}
                                    title={t.deskripsiTP}
                                    className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-900 dark:text-amber-200 font-mono-tabular font-semibold"
                                  >
                                    {t.kodeTP}
                                  </span>
                                ))
                              )}
                              {item.tpBelumTercapai.length > 3 && (
                                <span>+{item.tpBelumTercapai.length - 3}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {renderStatusPill(item.statusRemidial, item.kktp)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {targetInspectSub && (
                              <button
                                type="button"
                                onClick={() => openInspect(targetInspectSub)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                <Eye size={13} />
                                <span>
                                  {item.latestRemedialSubmission ? "Koreksi" : "Lihat"}
                                </span>
                              </button>
                            )}
                            {item.latestRemedialSubmission && (
                              <button
                                type="button"
                                onClick={() => requestDeleteRemedialForSummary(item)}
                                title="Hapus riwayat remidial (Nilai Final kembali ke nilai awal)"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                              >
                                <Trash2 size={13} />
                                <span>Hapus Remidial</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

      {/* Modal Inspect & Grade (Uraian & Semua 5 Soal Remidial) */}
      {activeSub && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="liquid-glass-strong rounded-3xl max-w-3xl w-full p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
            {(() => {
              const isRemReview = isRemedialSubmission(activeSub);
              const remInfo = submissionStatusMap.get(activeSub.id);
              const tpOk = activeSub.analisisTP.filter((t) => t.tercapai);
              const tpBad = activeSub.analisisTP.filter((t) => !t.tercapai);
              const rawDraftScore = Math.round(
                (draftDetails.reduce((a, b) => a + b.skorDiperoleh, 0) /
                  Math.max(
                    1,
                    draftDetails.reduce((a, b) => a + b.bobotMaksimal, 0)
                  )) *
                  100
              );

              return (
                <>
                  <div className="flex items-start justify-between gap-4 pb-3 border-b border-emerald-500/15">
                    <div>
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        {isRemReview
                          ? "Koreksi 5 Soal Asesmen Remidial"
                          : "Koreksi Jawaban & Analisis TP"}
                      </div>
                      <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                        {activeSub.namaSiswa} · {activeSub.kelas} ·{" "}
                        {activeSub.mataPelajaran}{" "}
                        {isRemReview
                          ? "(Remidial)"
                          : `(Percobaan ke-${activeSub.attemptNumber || 1})`}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSub(null)}
                      className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Ringkasan Nilai Final, Status Remidial & TP Tuntas / Perlu Bimbingan */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 space-y-1">
                      <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                        Nilai Final &amp; Status Remidial
                      </div>
                      <div className="text-2xl font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                        {isRemReview ? activeSub.kktp : remInfo?.nilaiFinal ?? rawDraftScore}
                        <span className="text-xs font-normal opacity-75"> / 100</span>
                      </div>
                      <div>
                        {remInfo && renderStatusPill(remInfo.status, activeSub.kktp)}
                      </div>
                      {isRemReview && (
                        <div className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80 pt-0.5">
                          Skor 5 Soal: {rawDraftScore}/100 · Nilai Final otomatis KKM{" "}
                          {activeSub.kktp}.
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-500/20 p-3.5 space-y-1.5">
                      <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                        TP Tuntas ({tpOk.length})
                      </div>
                      {tpOk.length === 0 ? (
                        <p className="text-xs text-emerald-800/60 dark:text-emerald-200/60">
                          Belum ada TP mencapai KKM ({activeSub.kktp}%).
                        </p>
                      ) : (
                        <ul className="space-y-1 text-xs text-emerald-950 dark:text-emerald-100 max-h-28 overflow-y-auto">
                          {tpOk.map((tp) => (
                            <li key={tp.kodeTP} className="flex justify-between gap-2">
                              <span className="truncate" title={tp.deskripsiTP}>
                                <strong>{tp.kodeTP}</strong> · {tp.deskripsiTP}
                              </span>
                              <span className="font-mono-tabular font-bold shrink-0 text-emerald-700 dark:text-emerald-300">
                                {tp.persentase}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl bg-amber-50/85 dark:bg-amber-950/25 border border-amber-500/25 p-3.5 space-y-1.5">
                      <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                        TP Perlu Bimbingan ({tpBad.length})
                      </div>
                      {tpBad.length === 0 ? (
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">
                          Seluruh TP sudah tuntas.
                        </p>
                      ) : (
                        <ul className="space-y-1 text-xs text-amber-950 dark:text-amber-100 max-h-28 overflow-y-auto">
                          {tpBad.map((tp) => (
                            <li key={tp.kodeTP} className="flex justify-between gap-2">
                              <span className="truncate" title={tp.deskripsiTP}>
                                <strong>{tp.kodeTP}</strong> · {tp.deskripsiTP}
                              </span>
                              <span className="font-mono-tabular font-bold shrink-0 text-red-700 dark:text-red-300">
                                {tp.persentase}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {(activeSub.autoSubmitPelanggaran ||
                    (activeSub.jumlahPelanggaran || 0) > 0) && (
                    <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-red-700 dark:text-red-300">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldAlert size={15} />
                          {activeSub.autoSubmitPelanggaran
                            ? "Catatan Anti-Cheat: Ujian Terkunci & Auto-Submit pada Pelanggaran ke-3"
                            : "Catatan Pelanggaran Fokus/Tab Selama Ujian"}
                        </span>
                        <span className="font-mono-tabular">
                          {activeSub.jumlahPelanggaran || 0}/3 Pelanggaran
                        </span>
                      </div>
                      {activeSub.riwayatPelanggaran &&
                        activeSub.riwayatPelanggaran.length > 0 && (
                          <ul className="space-y-1 text-xs text-red-900 dark:text-red-100">
                            {activeSub.riwayatPelanggaran.map((log, idx) => (
                              <li
                                key={idx}
                                className="flex items-center justify-between gap-2"
                              >
                                <span>
                                  <strong className="font-mono-tabular">
                                    #{log.pelanggaranKe}
                                  </strong>{" "}
                                  · {log.alasan}
                                </span>
                                <span className="font-mono-tabular text-[11px] opacity-75">
                                  {new Date(log.waktu).toLocaleTimeString("id-ID")}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                    </div>
                  )}

                  {draftDetails.some((d) => d.tipeSoal === TipeSoal.URAIAN) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4">
                      <div className="text-xs text-emerald-900 dark:text-emerald-100">
                        {isRemReview
                          ? "Pada asesmen remidial, Anda dapat mengoreksi seluruh 5 soal (termasuk soal objektif & uraian) maupun menjalankan ulang AI Auto-Grading untuk uraian."
                          : "Anda dapat menjalankan ulang AI Auto-Grading atau mengubah skor uraian secara manual di bawah ini."}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRegradeWithAI()}
                        disabled={regradingAI}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {regradingAI ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Sparkles size={14} />
                        )}
                        <span>
                          {regradingAI ? "Menilai..." : "Nilai Ulang dengan AI"}
                        </span>
                      </button>
                    </div>
                  )}

                  {aiStatusMsg && (
                    <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-950 dark:text-emerald-50">
                      {aiStatusMsg}
                    </div>
                  )}

                  <div className="space-y-4">
                    {(() => {
                      const isianCount = draftDetails.filter(
                        (item) => item.tipeSoal === TipeSoal.ISIAN_SINGKAT
                      ).length;
                      const uraianCount = draftDetails.filter(
                        (item) => item.tipeSoal === TipeSoal.URAIAN
                      ).length;
                      if (isianCount === 0 && uraianCount === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-950/5 dark:bg-emerald-950/45 border border-emerald-500/15 px-3.5 py-2.5">
                          <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                            Filter Soal di Modal Koreksi:
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setModalTypeFilter("all")}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                modalTypeFilter === "all"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-white/70 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-100"
                              }`}
                            >
                              Semua Soal ({draftDetails.length})
                            </button>
                            {isianCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setModalTypeFilter("isian")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                  modalTypeFilter === "isian"
                                    ? "bg-sky-600 text-white"
                                    : "bg-white/70 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-100"
                                }`}
                              >
                                Jawaban Isian ({isianCount})
                              </button>
                            )}
                            {uraianCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setModalTypeFilter("uraian")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                  modalTypeFilter === "uraian"
                                    ? "bg-emerald-600 text-white"
                                    : "bg-white/70 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-100"
                                }`}
                              >
                                Soal Uraian ({uraianCount})
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {draftDetails.map((d, idx) => {
                      if (
                        modalTypeFilter === "isian" &&
                        d.tipeSoal !== TipeSoal.ISIAN_SINGKAT
                      ) {
                        return null;
                      }
                      if (modalTypeFilter === "uraian" && d.tipeSoal !== TipeSoal.URAIAN) {
                        return null;
                      }
                      const q = allQuestionPool.find((item) => item.id === d.questionId);
                      const isEssay = d.tipeSoal === TipeSoal.URAIAN;
                      const isShortAnswer = d.tipeSoal === TipeSoal.ISIAN_SINGKAT;
                      const canGradeThisQuestion = isRemReview || isEssay || isShortAnswer;
                      const halfPoint = Math.round((d.bobotMaksimal / 2) * 10) / 10;

                      return (
                        <div
                          key={d.questionId}
                          className="rounded-xl bg-white/70 dark:bg-emerald-950/45 border border-emerald-600/15 p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-emerald-800 dark:text-emerald-200">
                              Soal #{idx + 1} · {d.kodeTP} ·{" "}
                              {getTipeSoalLabel(d.tipeSoal)}
                            </span>
                            <div className="flex items-center gap-2">
                              {d.dinilaiOleh === "guru" && (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                                  Dikoreksi Guru
                                </span>
                              )}
                              <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                                Skor: {d.skorDiperoleh} / {d.bobotMaksimal}
                              </span>
                            </div>
                          </div>

                          {q && (
                            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                              {q.pertanyaan}
                            </p>
                          )}

                          <div className="text-xs text-emerald-900 dark:text-emerald-100 bg-emerald-950/5 dark:bg-emerald-900/35 rounded-lg p-3">
                            <span className="font-semibold block mb-1">Jawaban Siswa:</span>
                            <div className="leading-relaxed whitespace-pre-wrap break-words">
                              {Array.isArray(d.jawabanSiswa)
                                ? d.jawabanSiswa.join("\n") || "(Kosong)"
                                : d.jawabanSiswa || "(Kosong)"}
                            </div>
                          </div>

                          {canGradeThisQuestion && (
                            <div className="pt-2 space-y-3 border-t border-emerald-500/15">
                              {q && !isEssay && (
                                <div className="text-xs text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed">
                                  <span className="font-semibold">Kunci Jawaban: </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {Array.isArray(q.kunciJawaban)
                                      ? q.kunciJawaban.join(" | ")
                                      : q.kunciJawaban}
                                  </span>
                                </div>
                              )}

                              {q?.rubrik && (
                                <div className="text-xs text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed">
                                  <span className="font-semibold">
                                    {isEssay ? "Rubrik: " : "Pembahasan: "}
                                  </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {q.rubrik}
                                  </span>
                                </div>
                              )}

                              {d.catatanAI && (
                                <div className="text-xs text-emerald-900 dark:text-emerald-100 bg-emerald-500/10 rounded-lg p-3 leading-relaxed">
                                  <span className="font-semibold">
                                    Analisis AI ({d.statusKualitas || "Dinilai"}):{" "}
                                  </span>
                                  <span className="whitespace-pre-wrap break-words">
                                    {d.catatanAI}
                                  </span>
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-semibold text-emerald-800/75 dark:text-emerald-200/75 mr-1">
                                  Koreksi Cepat:
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleScoreChange(
                                      d.questionId,
                                      d.bobotMaksimal,
                                      d.bobotMaksimal
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold cursor-pointer"
                                >
                                  Benar ({d.bobotMaksimal})
                                </button>
                                {d.bobotMaksimal > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleScoreChange(
                                        d.questionId,
                                        halfPoint,
                                        d.bobotMaksimal
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                                  >
                                    Sebagian ({halfPoint})
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleScoreChange(d.questionId, 0, d.bobotMaksimal)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-red-500/12 hover:bg-red-500/22 text-red-700 dark:text-red-300 text-[11px] font-bold cursor-pointer"
                                >
                                  Salah (0)
                                </button>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                                  <div>
                                    <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                                      Revisi Skor (Maks {d.bobotMaksimal})
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={d.bobotMaksimal}
                                      step={0.5}
                                      value={d.skorDiperoleh}
                                      onChange={(e) =>
                                        handleScoreChange(
                                          d.questionId,
                                          Number(e.target.value) || 0,
                                          d.bobotMaksimal
                                        )
                                      }
                                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm font-mono-tabular font-bold text-emerald-950 dark:text-emerald-50"
                                    />
                                  </div>

                                  <div className="sm:col-span-2">
                                    <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                                      Catatan Guru (Opsional)
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={d.catatanGuru || ""}
                                      onChange={(e) =>
                                        handleTeacherNoteChange(
                                          d.questionId,
                                          e.target.value
                                        )
                                      }
                                      placeholder="Tambahkan catatan umpan balik untuk siswa..."
                                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm leading-relaxed whitespace-pre-wrap text-emerald-950 dark:text-emerald-50"
                                    />
                                  </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-emerald-500/15">
                    <div className="space-y-0.5 font-mono-tabular text-emerald-950 dark:text-emerald-50">
                      <div className="text-sm font-bold">
                        {isRemReview ? "Skor 5 Soal Baru: " : "Total Skor Baru: "}
                        {rawDraftScore}/100
                      </div>
                      {isRemReview && (
                        <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          Nilai Final Siswa (Otomatis KKM): {activeSub.kktp}/100
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {isRemReview && (
                        <button
                          type="button"
                          onClick={() => requestDeleteSubmission(activeSub)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-2xl bg-red-500/12 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs sm:text-sm font-semibold cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>Hapus Riwayat Remidial</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveSub(null)}
                        className="min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
                      >
                        Tutup
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveReview}
                        className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                      >
                        {isRemReview
                          ? "Simpan Koreksi Remidial"
                          : "Simpan & Sahkan Nilai"}
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Riwayat Remidial / Pengumpulan */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5 text-red-700 dark:text-red-300">
                <Trash2 size={20} className="shrink-0" />
                <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                  {confirmDelete.isRemedial
                    ? "Hapus Riwayat Remidial?"
                    : "Hapus Data Pengumpulan Ujian?"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {confirmDelete.isRemedial ? (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 leading-relaxed space-y-2">
                <p>
                  Anda akan menghapus riwayat asesmen remidial milik{" "}
                  <strong>{confirmDelete.namaSiswa}</strong> ({confirmDelete.kelas}) pada mata
                  pelajaran <strong>{confirmDelete.mataPelajaran}</strong>.
                </p>
                <p>
                  Setelah dihapus, <strong>Nilai Final siswa akan otomatis kembali ke nilai sebelum remidial</strong>{" "}
                  (
                  <strong className="font-mono-tabular">
                    {confirmDelete.nilaiAwalBeforeRemedial !== null &&
                    confirmDelete.nilaiAwalBeforeRemedial !== undefined
                      ? `${confirmDelete.nilaiAwalBeforeRemedial}/100`
                      : "Belum Ada Nilai Utama"}
                  </strong>
                  ) dan status remidialnya kembali menjadi{" "}
                  <strong>
                    {confirmDelete.nilaiAwalBeforeRemedial !== null &&
                    confirmDelete.nilaiAwalBeforeRemedial !== undefined &&
                    confirmDelete.nilaiAwalBeforeRemedial >= confirmDelete.kktp
                      ? "Tuntas"
                      : "Perlu Remidial"}
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <p className="text-xs text-emerald-900 dark:text-emerald-100 leading-relaxed">
                Yakin ingin menghapus data pengumpulan ujian milik{" "}
                <strong>{confirmDelete.namaSiswa}</strong> pada mata pelajaran{" "}
                <strong>{confirmDelete.mataPelajaran}</strong>? Tindakan ini tidak dapat
                dibatalkan.
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>
                  {confirmDelete.isRemedial ? "Ya, Hapus Riwayat Remidial" : "Ya, Hapus Data"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
