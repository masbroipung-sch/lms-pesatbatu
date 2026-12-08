import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Loader2,
  Maximize2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  ActiveSession,
  InProgressExam,
  Question,
  QuestionScoreDetail,
  StudentSubmission,
  SubjectConfig,
  TipeSoal,
  ViolationLog,
} from "../types/cbt";
import {
  buildTPAnalysis,
  getTipeSoalLabel,
  gradeObjectiveQuestion,
  requestAIEssayGrading,
} from "../utils/grading";
import { clearInProgressExam, saveInProgressExam } from "../utils/storage";
import { REMEDIAL_DURATION_MINUTES } from "../utils/remedial";

interface ExamRunnerProps {
  subject: SubjectConfig;
  questions: Question[];
  session: ActiveSession;
  examMode?: "utama" | "remidial";
  initialProgress?: InProgressExam | null;
  onFinish: (submission: StudentSubmission, aiWarning?: string) => void;
  onExitWithoutSubmit: () => void;
}

const MAX_VIOLATIONS = 3;

export async function requestFullscreenSafe(): Promise<boolean> {
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement) return true;
    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return Boolean(document.fullscreenElement);
    }
    if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function exitFullscreenSafe(): Promise<void> {
  try {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (doc.webkitExitFullscreen && document.fullscreenElement) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit fullscreen failures
  }
}

export function ExamRunner({
  subject,
  questions,
  session,
  examMode = "utama",
  initialProgress,
  onFinish,
  onExitWithoutSubmit,
}: ExamRunnerProps) {
  const isRemedial = examMode === "remidial";
  const student = session.student!;
  const studentKey = isRemedial
    ? `${student.id}_${subject.id}_remidial`
    : `${student.id}_${subject.id}`;

  const [startedAt] = useState<number>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? initialProgress.startedAt
      : Date.now()
  );
  const totalDurationSec =
    (isRemedial ? Math.min(subject.durasiMenit, REMEDIAL_DURATION_MINUTES) : subject.durasiMenit) *
    60;

  const [answers, setAnswers] = useState<Record<string, string | string[]>>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? initialProgress.answers
      : {}
  );
  const [flagged, setFlagged] = useState<string[]>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? initialProgress.flagged
      : []
  );
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? Math.min(initialProgress.currentIndex, Math.max(0, questions.length - 1))
      : 0
  );

  // Anti-Cheat State (persisted across reloads)
  const [violationCount, setViolationCount] = useState<number>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? initialProgress.violationCount || 0
      : 0
  );
  const [violationLogs, setViolationLogs] = useState<ViolationLog[]>(() =>
    initialProgress && initialProgress.studentKey === studentKey
      ? initialProgress.violationLogs || []
      : []
  );
  const [warningStrike, setWarningStrike] = useState<number | null>(null);
  const [lastViolationReason, setLastViolationReason] = useState<string>("");
  const [isLockedByCheat, setIsLockedByCheat] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false
  );
  const [requireFullscreenGate, setRequireFullscreenGate] = useState<boolean>(false);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    return Math.max(0, totalDurationSec - elapsed);
  });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittedRef = useRef(false);
  const violationCountRef = useRef(violationCount);
  const violationLogsRef = useRef(violationLogs);
  const warningOpenRef = useRef(false);
  const lastViolationTsRef = useRef(0);
  const wasFullscreenRef = useRef(
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false
  );
  const fullscreenBlockedRef = useRef(false);

  useEffect(() => {
    violationCountRef.current = violationCount;
  }, [violationCount]);

  useEffect(() => {
    violationLogsRef.current = violationLogs;
  }, [violationLogs]);

  useEffect(() => {
    warningOpenRef.current = warningStrike !== null;
  }, [warningStrike]);

  // Persist progress (including violation strikes) to localStorage on change
  useEffect(() => {
    if (submittedRef.current) return;
    saveInProgressExam({
      subjectId: subject.id,
      mataPelajaran: subject.nama,
      jenisAsesmen: examMode,
      studentKey,
      startedAt,
      durationSeconds: totalDurationSec,
      answers,
      flagged,
      currentIndex,
      violationCount,
      violationLogs,
    });
  }, [
    answers,
    flagged,
    currentIndex,
    violationCount,
    violationLogs,
    subject.id,
    subject.nama,
    examMode,
    studentKey,
    startedAt,
    totalDurationSec,
  ]);

  const handleSubmitExam = useCallback(
    async (options?: {
      autoSubmittedByCheat?: boolean;
      overrideViolationCount?: number;
      overrideViolationLogs?: ViolationLog[];
    }) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setIsSubmitting(true);
      setConfirmOpen(false);
      setWarningStrike(null);

      const endTimestamp = Date.now();
      const durasiDetik = Math.max(1, Math.floor((endTimestamp - startedAt) / 1000));

      // 1. Grade all objective questions instantly
      const objectiveDetails: Record<string, QuestionScoreDetail> = {};
      const essayQuestions: Question[] = [];

      for (const q of questions) {
        if (q.tipeSoal === TipeSoal.URAIAN) {
          essayQuestions.push(q);
        } else {
          objectiveDetails[q.id] = gradeObjectiveQuestion(q, answers[q.id]);
        }
      }

      // 2. Call AI Auto-Grading for Uraian questions
      let aiWarning: string | undefined;
      let aiMap: Record<
        string,
        {
          skor: number;
          catatanAI: string;
          statusKualitas: "Sangat Baik" | "Baik" | "Cukup" | "Perlu Perbaikan";
        }
      > = {};

      if (essayQuestions.length > 0) {
        const aiResp = await requestAIEssayGrading(essayQuestions, answers);
        aiMap = aiResp.results;
        aiWarning = aiResp.aiError;
      }

      // 3. Combine into ordered QuestionScoreDetail[]
      const detailJawaban: QuestionScoreDetail[] = questions.map((q) => {
        if (q.tipeSoal !== TipeSoal.URAIAN) {
          return objectiveDetails[q.id];
        }

        const essayAns = typeof answers[q.id] === "string" ? (answers[q.id] as string) : "";
        const aiResult = aiMap[q.id];
        const max = Number(q.bobotSkor) || 0;

        if (aiResult) {
          const skor = Math.max(0, Math.min(max, aiResult.skor));
          return {
            questionId: q.id,
            tipeSoal: q.tipeSoal,
            kodeTP: q.kodeTP,
            deskripsiTP: q.deskripsiTP,
            jawabanSiswa: essayAns,
            skorDiperoleh: skor,
            bobotMaksimal: max,
            benar: max > 0 ? skor / max >= 0.75 : false,
            dinilaiOleh: "ai",
            catatanAI: aiResult.catatanAI,
            statusKualitas: aiResult.statusKualitas,
          };
        }

        return {
          questionId: q.id,
          tipeSoal: q.tipeSoal,
          kodeTP: q.kodeTP,
          deskripsiTP: q.deskripsiTP,
          jawabanSiswa: essayAns,
          skorDiperoleh: 0,
          bobotMaksimal: max,
          benar: false,
          dinilaiOleh: essayAns.trim() ? "menunggu" : "sistem",
          catatanAI: essayAns.trim()
            ? "Menunggu penilaian guru atau evaluasi ulang AI."
            : "Tidak ada jawaban yang diisi.",
        };
      });

      const totalPoinDiperoleh =
        Math.round(detailJawaban.reduce((acc, d) => acc + d.skorDiperoleh, 0) * 10) / 10;
      const totalPoinMaksimal = detailJawaban.reduce((acc, d) => acc + d.bobotMaksimal, 0);
      const rawScore =
        totalPoinMaksimal > 0 ? Math.round((totalPoinDiperoleh / totalPoinMaksimal) * 100) : 0;

      // Jika asesmen remidial telah dilaksanakan, nilai final otomatis menjadi KKM
      const nilaiFinal = isRemedial ? subject.kktp : rawScore;
      const skorAkhir = nilaiFinal;
      const tuntas = isRemedial ? true : rawScore >= subject.kktp;
      const statusRemidial = isRemedial
        ? "sudah_remidial"
        : rawScore >= subject.kktp
        ? "tuntas"
        : "perlu_remidial";

      const analisisTP = buildTPAnalysis(detailJawaban, subject.kktp);
      const hasEssay = essayQuestions.length > 0;
      const finalViolationCount =
        options?.overrideViolationCount ?? violationCountRef.current;
      const finalViolationLogs =
        options?.overrideViolationLogs ?? violationLogsRef.current;

      const submission: StudentSubmission = {
        id: isRemedial
          ? `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        studentId: student.id,
        namaSiswa: student.nama,
        kelas: student.kelas,
        noAbsen: student.noAbsen,
        mataPelajaran: subject.nama,
        jenisAsesmen: examMode,
        waktuMulai: new Date(startedAt).toISOString(),
        waktuSelesai: new Date(endTimestamp).toISOString(),
        durasiDetik,
        skorAkhir,
        skorAsli: rawScore,
        nilaiFinal,
        totalPoinDiperoleh,
        totalPoinMaksimal,
        kktp: subject.kktp,
        tuntas,
        statusRemidial,
        perluTinjauanGuru: isRemedial || hasEssay,
        sudahDitinjauGuru: false,
        jumlahPelanggaran: finalViolationCount,
        riwayatPelanggaran: finalViolationLogs,
        autoSubmitPelanggaran: Boolean(options?.autoSubmittedByCheat),
        detailJawaban,
        analisisTP,
      };

      clearInProgressExam();
      await exitFullscreenSafe();
      setIsSubmitting(false);
      onFinish(submission, aiWarning);
    },
    [answers, examMode, isRemedial, onFinish, questions, startedAt, student, subject]
  );

  // Record Anti-Cheat Violation Strike
  const registerViolation = useCallback(
    (alasan: string) => {
      if (questions.length === 0) return;
      if (submittedRef.current || isSubmitting || isLockedByCheat) return;
      if (warningOpenRef.current) return;

      const now = Date.now();
      if (now - lastViolationTsRef.current < 1200) return;
      lastViolationTsRef.current = now;

      const nextCount = violationCountRef.current + 1;
      const newLog: ViolationLog = {
        pelanggaranKe: nextCount,
        waktu: new Date(now).toISOString(),
        alasan,
      };
      const nextLogs = [...violationLogsRef.current, newLog];

      violationCountRef.current = nextCount;
      violationLogsRef.current = nextLogs;
      setViolationCount(nextCount);
      setViolationLogs(nextLogs);
      setLastViolationReason(alasan);

      if (nextCount >= MAX_VIOLATIONS) {
        setIsLockedByCheat(true);
        setWarningStrike(null);
        setConfirmOpen(false);
        void handleSubmitExam({
          autoSubmittedByCheat: true,
          overrideViolationCount: nextCount,
          overrideViolationLogs: nextLogs,
        });
      } else {
        setWarningStrike(nextCount);
      }
    },
    [handleSubmitExam, isLockedByCheat, isSubmitting, questions.length]
  );

  // Attempt fullscreen safely on mount; if browser requires direct gesture (e.g. reload), show gate
  useEffect(() => {
    if (questions.length === 0) return;
    if (document.fullscreenElement) {
      wasFullscreenRef.current = true;
      setIsFullscreen(true);
      setRequireFullscreenGate(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || document.fullscreenElement) {
        if (document.fullscreenElement) {
          wasFullscreenRef.current = true;
          setIsFullscreen(true);
          setRequireFullscreenGate(false);
        }
        return;
      }
      void requestFullscreenSafe().then((entered) => {
        if (cancelled) return;
        if (entered || document.fullscreenElement) {
          wasFullscreenRef.current = true;
          setIsFullscreen(true);
          setRequireFullscreenGate(false);
        } else if (document.fullscreenEnabled && !fullscreenBlockedRef.current) {
          setRequireFullscreenGate(true);
        }
      });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [questions.length]);

  // Monitor Fullscreen, Visibility API (Tab Switch), Window Blur, and Block Text Interaction
  useEffect(() => {
    if (questions.length === 0) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        registerViolation("Berpindah tab atau meminimalkan jendela browser");
      }
    };

    const handleWindowBlur = () => {
      // Short delay to avoid duplicate double-firing or internal focus transitions
      window.setTimeout(() => {
        if (submittedRef.current) return;
        if (!document.hasFocus() || document.hidden) {
          registerViolation("Keluar dari fokus jendela ujian atau membuka aplikasi lain");
        }
      }, 80);
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        wasFullscreenRef.current = true;
        setRequireFullscreenGate(false);
      } else if (wasFullscreenRef.current && !submittedRef.current && !isSubmitting) {
        registerViolation("Keluar dari mode layar penuh (Full-Screen)");
      }
    };

    const preventContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const preventClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
    };

    const preventShortcutKeys = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "u", "s", "p"].includes(key)) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === "a") {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
        if (!isEditable) {
          e.preventDefault();
        }
      }
      if (e.key === "PrintScreen") {
        e.preventDefault();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("contextmenu", preventContextMenu);
    document.addEventListener("copy", preventClipboard);
    document.addEventListener("cut", preventClipboard);
    document.addEventListener("paste", preventClipboard);
    window.addEventListener("keydown", preventShortcutKeys);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("contextmenu", preventContextMenu);
      document.removeEventListener("copy", preventClipboard);
      document.removeEventListener("cut", preventClipboard);
      document.removeEventListener("paste", preventClipboard);
      window.removeEventListener("keydown", preventShortcutKeys);
    };
  }, [isSubmitting, questions.length, registerViolation]);

  // Countdown timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const next = Math.max(0, totalDurationSec - elapsed);
      setRemainingSeconds(next);
      if (next === 0 && !submittedRef.current) {
        window.clearInterval(timer);
        void handleSubmitExam();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt, totalDurationSec, handleSubmitExam]);

  const handleReturnToExam = async () => {
    const ok = await requestFullscreenSafe();
    if (ok) {
      wasFullscreenRef.current = true;
      setIsFullscreen(true);
    } else {
      fullscreenBlockedRef.current = true;
    }
    setRequireFullscreenGate(false);
    setWarningStrike(null);
    window.focus();
  };

  const handleEnterFullscreenFromGate = async () => {
    const ok = await requestFullscreenSafe();
    if (ok) {
      wasFullscreenRef.current = true;
      setIsFullscreen(true);
    } else {
      fullscreenBlockedRef.current = true;
    }
    setRequireFullscreenGate(false);
  };

  const currentQuestion = questions[currentIndex];

  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const ans = answers[q.id];
      if (Array.isArray(ans)) return ans.length > 0;
      return typeof ans === "string" && ans.trim().length > 0;
    }).length;
  }, [answers, questions]);

  const isQuestionAnswered = (qId: string) => {
    const ans = answers[qId];
    if (Array.isArray(ans)) return ans.length > 0;
    return typeof ans === "string" && ans.trim().length > 0;
  };

  const toggleFlag = (qId: string) => {
    setFlagged((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]
    );
  };

  const handleToggleCheckboxOption = (qId: string, option: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
      const exists = current.includes(option);
      const next = exists ? current.filter((item) => item !== option) : [...current, option];
      return { ...prev, [qId]: next };
    });
  };

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(
        2,
        "0"
      )}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const blockInputClipboard = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    e.preventDefault();
  };

  if (!currentQuestion) {
    return (
      <div className="min-h-screen emerald-ambient-canvas flex items-center justify-center p-6">
        <div className="liquid-glass-strong rounded-3xl p-8 max-w-md text-center space-y-4">
          <AlertCircle size={32} className="mx-auto text-amber-600" />
          <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
            Belum Ada Soal pada Mata Pelajaran Ini
          </h2>
          <p className="text-sm text-emerald-800/80 dark:text-emerald-200/80">
            Hubungi guru atau admin untuk menambahkan butir soal pada mata pelajaran{" "}
            {subject.nama} ({student.kelas}).
          </p>
          <button
            type="button"
            onClick={() => {
              clearInProgressExam();
              void exitFullscreenSafe();
              onExitWithoutSubmit();
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isLowTime = remainingSeconds <= 300;

  return (
    <div
      className="min-h-screen emerald-ambient-canvas flex flex-col select-none"
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onPaste={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Top Exam Header */}
      <header className="sticky top-0 z-30 tg-topbar px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {isRemedial ? "ASESMEN REMIDIAL (5 SOAL) · " : ""}
              {subject.kode} · {student.nama} ({student.kelas} · Absen {student.noAbsen})
            </div>
            <h1 className="text-base md:text-lg font-bold text-emerald-950 dark:text-emerald-50 truncate">
              {isRemedial ? `Remidial — ${subject.nama}` : subject.nama}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Anti-Cheat Status Indicator */}
            <div
              className={`px-3 py-2 rounded-2xl border flex items-center gap-1.5 text-xs font-semibold font-mono-tabular ${
                violationCount > 0
                  ? "bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300"
                  : "bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-200"
              }`}
              title="Sistem Keamanan Anti-Mencontek Aktif"
            >
              {violationCount > 0 ? <ShieldAlert size={14} /> : <ShieldCheck size={14} />}
              <span>
                Pelanggaran {violationCount}/{MAX_VIOLATIONS}
              </span>
            </div>

            {!isFullscreen && document.fullscreenEnabled && !fullscreenBlockedRef.current && (
              <button
                type="button"
                onClick={() => void handleEnterFullscreenFromGate()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-500/25 cursor-pointer"
              >
                <Maximize2 size={14} />
                <span>Layar Penuh</span>
              </button>
            )}

            <div
              className={`px-3.5 py-2 rounded-2xl border flex items-center gap-2 font-mono-tabular text-sm font-bold ${
                isLowTime
                  ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
                  : "bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-200"
              }`}
            >
              <Clock size={16} />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={isSubmitting || isLockedByCheat}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Send size={15} />
              <span>Kumpulkan Ujian</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Column Exam Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Question Stage */}
        <section className="lg:col-span-8 liquid-glass-strong rounded-3xl p-5 sm:p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-emerald-500/15">
            <div className="text-xs font-medium text-emerald-800/80 dark:text-emerald-200/80">
              Soal {currentIndex + 1} dari {questions.length} ·{" "}
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {getTipeSoalLabel(currentQuestion.tipeSoal)}
              </span>{" "}
              · <span className="font-mono-tabular">{currentQuestion.kodeTP}</span>
            </div>

            <div className="text-xs font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
              Bobot {currentQuestion.bobotSkor} Poin
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 whitespace-pre-line">
              Tujuan Pembelajaran: {currentQuestion.deskripsiTP}
            </p>
            <h2 className="text-base md:text-lg font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
              {currentQuestion.pertanyaan}
            </h2>
            {currentQuestion.gambarUrl && (
              <div className="pt-1.5">
                <img
                  src={currentQuestion.gambarUrl}
                  alt={currentQuestion.gambarAlt || `Ilustrasi soal ${currentIndex + 1}`}
                  className="max-h-72 max-w-full rounded-2xl border border-emerald-900/10 dark:border-white/12 bg-white/85 dark:bg-emerald-950/50 object-contain p-2"
                />
              </div>
            )}
          </div>

          {/* Answer Input Area by Question Type */}
          <div className="pt-2">
            {currentQuestion.tipeSoal === TipeSoal.PG && (
              <div className="space-y-2.5" role="radiogroup" aria-label="Pilihan Ganda">
                {currentQuestion.opsiJawaban.map((opsi, idx) => {
                  const selected = answers[currentQuestion.id] === opsi;
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={`${currentQuestion.id}-${idx}`}
                      type="button"
                      disabled={isLockedByCheat}
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opsi }))
                      }
                      className={`w-full min-h-[48px] text-left px-4 py-3.5 rounded-2xl border flex items-start gap-3.5 cursor-pointer ${
                        selected
                          ? "bg-emerald-600/12 border-emerald-600 ring-1 ring-emerald-500/30 text-emerald-950 dark:text-emerald-50"
                          : "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/10 dark:border-white/10 hover:border-emerald-500/45 text-emerald-900 dark:text-emerald-100"
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-xl shrink-0 flex items-center justify-center text-xs font-bold font-mono-tabular ${
                          selected
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-950/8 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200"
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm md:text-base leading-relaxed pt-0.5 whitespace-pre-wrap break-words text-left">
                        {opsi}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.tipeSoal === TipeSoal.PG_KOMPLEKS && (
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Pilih lebih dari satu jawaban yang menurut Anda benar:
                </p>
                {currentQuestion.opsiJawaban.map((opsi, idx) => {
                  const selectedList = Array.isArray(answers[currentQuestion.id])
                    ? (answers[currentQuestion.id] as string[])
                    : [];
                  const checked = selectedList.includes(opsi);

                  return (
                    <button
                      key={`${currentQuestion.id}-chk-${idx}`}
                      type="button"
                      disabled={isLockedByCheat}
                      onClick={() => handleToggleCheckboxOption(currentQuestion.id, opsi)}
                      className={`w-full min-h-[48px] text-left px-4 py-3.5 rounded-2xl border flex items-start gap-3.5 cursor-pointer ${
                        checked
                          ? "bg-emerald-600/12 border-emerald-600 ring-1 ring-emerald-500/30 text-emerald-950 dark:text-emerald-50"
                          : "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/10 dark:border-white/10 hover:border-emerald-500/45 text-emerald-900 dark:text-emerald-100"
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border mt-0.5 ${
                          checked
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "bg-white dark:bg-emerald-950 border-emerald-600/30"
                        }`}
                      >
                        {checked && <Check size={14} />}
                      </span>
                      <span className="text-sm md:text-base leading-relaxed whitespace-pre-wrap break-words text-left">
                        {opsi}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.tipeSoal === TipeSoal.ISIAN_SINGKAT && (
              <div className="space-y-2">
                <label
                  htmlFor="input-isian-singkat"
                  className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100"
                >
                  Jawaban Singkat Anda
                </label>
                <input
                  id="input-isian-singkat"
                  type="text"
                  disabled={isLockedByCheat}
                  autoComplete="off"
                  value={
                    typeof answers[currentQuestion.id] === "string"
                      ? (answers[currentQuestion.id] as string)
                      : ""
                  }
                  onChange={(e) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [currentQuestion.id]: e.target.value,
                    }))
                  }
                  onCopy={blockInputClipboard}
                  onCut={blockInputClipboard}
                  onPaste={blockInputClipboard}
                  onContextMenu={(e) => e.preventDefault()}
                  placeholder="Ketik jawaban singkat dengan jelas..."
                  className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/15 dark:border-white/15 text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-base select-text"
                />
                <p className="text-xs text-emerald-800/65 dark:text-emerald-200/65">
                  Penilaian otomatis bersifat toleran terhadap perbedaan huruf kapital atau huruf kecil. Fitur salin/tempel dinonaktifkan.
                </p>
              </div>
            )}

            {currentQuestion.tipeSoal === TipeSoal.URAIAN && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="input-uraian"
                    className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100"
                  >
                    Jawaban Uraian / Esai
                  </label>
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                    <Sparkles size={13} />
                    <span>Dinilai AI berdasarkan rubrik</span>
                  </span>
                </div>
                <textarea
                  id="input-uraian"
                  rows={6}
                  disabled={isLockedByCheat}
                  value={
                    typeof answers[currentQuestion.id] === "string"
                      ? (answers[currentQuestion.id] as string)
                      : ""
                  }
                  onChange={(e) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [currentQuestion.id]: e.target.value,
                    }))
                  }
                  onCopy={blockInputClipboard}
                  onCut={blockInputClipboard}
                  onPaste={blockInputClipboard}
                  onContextMenu={(e) => e.preventDefault()}
                  placeholder="Tuliskan penjelasan lengkap, langkah perhitungan, atau argumen Anda di sini..."
                  className="w-full px-4 py-3 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/15 dark:border-white/15 text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-sm md:text-base leading-relaxed whitespace-pre-wrap select-text"
                />
                <div className="flex items-center justify-between text-xs text-emerald-800/65 dark:text-emerald-200/65 font-mono-tabular">
                  <span>
                    {(
                      (typeof answers[currentQuestion.id] === "string"
                        ? (answers[currentQuestion.id] as string)
                        : ""
                      )
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean).length
                    )}{" "}
                    kata
                  </span>
                  <span>
                    {(typeof answers[currentQuestion.id] === "string"
                      ? (answers[currentQuestion.id] as string).length
                      : 0)}{" "}
                    karakter
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Question Navigation */}
          <div className="pt-4 border-t border-emerald-500/15 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
              disabled={currentIndex === 0 || isLockedByCheat}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft size={16} />
              <span>Sebelumnya</span>
            </button>

            <button
              type="button"
              disabled={isLockedByCheat}
              onClick={() => toggleFlag(currentQuestion.id)}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl text-sm font-semibold border cursor-pointer ${
                flagged.includes(currentQuestion.id)
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-200"
                  : "liquid-glass text-emerald-900 dark:text-emerald-100 hover:bg-amber-500/10"
              }`}
            >
              <Flag size={15} />
              <span>
                {flagged.includes(currentQuestion.id) ? "Ditandai Ragu-ragu" : "Tandai Ragu-ragu"}
              </span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                disabled={isLockedByCheat}
                onClick={() =>
                  setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))
                }
                className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <span>Berikutnya</span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                disabled={isLockedByCheat}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Send size={15} />
                <span>Selesai & Kumpulkan</span>
              </button>
            )}
          </div>
        </section>

        {/* Right: Question Navigator Sidebar */}
        <aside className="lg:col-span-4 liquid-glass rounded-3xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Navigasi Nomor Soal
            </h3>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 mt-1 font-mono-tabular">
              Terjawab {answeredCount} dari {questions.length} soal
            </p>
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isDone = isQuestionAnswered(q.id);
              const isFlag = flagged.includes(q.id);

              let colorClass =
                "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/12 dark:border-white/12 text-emerald-900 dark:text-emerald-100";
              if (isFlag) {
                colorClass =
                  "bg-amber-500/20 border-amber-500/60 text-amber-900 dark:text-amber-100";
              } else if (isDone) {
                colorClass =
                  "bg-emerald-600 border-emerald-600 text-white";
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={isLockedByCheat}
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-11 rounded-2xl border font-mono-tabular text-sm font-bold cursor-pointer ${colorClass} ${
                    isCurrent ? "ring-2 ring-emerald-400 ring-offset-2 ring-offset-transparent" : ""
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-emerald-500/15 space-y-2 text-xs text-emerald-800/80 dark:text-emerald-200/80">
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded-md bg-emerald-600 inline-block shrink-0" />
              <span>Sudah Dijawab</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded-md bg-amber-500/30 border border-amber-500 inline-block shrink-0" />
              <span>Ditandai Ragu-ragu</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded-md bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-600/30 inline-block shrink-0" />
              <span>Belum Dijawab</span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/10 dark:border-white/10 p-3.5 text-[11px] text-emerald-800/80 dark:text-emerald-200/80 space-y-1 leading-relaxed">
            <div className="font-bold text-emerald-900 dark:text-emerald-100 flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-600 dark:text-emerald-400" />
              <span>Keamanan Ujian Aktif</span>
            </div>
            <p>
              Mode layar penuh, deteksi pindah tab/fokus (maksimal 3 pelanggaran), serta blokir klik kanan, salin, dan tempel diterapkan selama ujian.
            </p>
          </div>

          <button
            type="button"
            disabled={isLockedByCheat}
            onClick={() => {
              clearInProgressExam();
              void exitFullscreenSafe();
              onExitWithoutSubmit();
            }}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/10 cursor-pointer"
          >
            Keluar Sementara (Batalkan Sesi)
          </button>
        </aside>
      </main>

      {/* Initial Mandatory Fullscreen Gate (e.g. if page reloaded outside fullscreen) */}
      {requireFullscreenGate &&
        !isFullscreen &&
        warningStrike === null &&
        !isSubmitting &&
        !isLockedByCheat &&
        !fullscreenBlockedRef.current && (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-7 text-center space-y-4 border border-emerald-400/30">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <Maximize2 size={24} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Mode Layar Penuh Wajib Aktif
                </h3>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed">
                  Untuk menjaga kejujuran asesmen, ujian {subject.nama} wajib dikerjakan dalam mode layar penuh (Full-Screen).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleEnterFullscreenFromGate()}
                className="w-full min-h-[46px] py-3 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer"
              >
                Aktifkan Layar Penuh & Mulai Ujian
              </button>
            </div>
          </div>
        )}

      {/* Anti-Cheat Strike 1 & 2 Hard Warning Modal */}
      {warningStrike !== null && warningStrike < MAX_VIOLATIONS && !isSubmitting && (
        <div
          className="fixed inset-0 z-50 bg-red-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="anti-cheat-warning-title"
        >
          <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-7 text-center space-y-5 border-2 border-red-500/60">
            <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/35 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
              <AlertTriangle size={30} />
            </div>

            <div className="space-y-2">
              <div className="inline-block px-3 py-1 rounded-xl bg-red-500/15 border border-red-500/30 text-xs font-bold font-mono-tabular text-red-700 dark:text-red-300">
                PERINGATAN PELANGGARAN {warningStrike} / {MAX_VIOLATIONS}
              </div>

              <h3
                id="anti-cheat-warning-title"
                className="text-base md:text-lg font-extrabold text-red-700 dark:text-red-300 leading-snug"
              >
                Peringatan! Anda dilarang meninggalkan halaman atau membuka tab lain selama ujian berlangsung.
              </h3>

              {lastViolationReason && (
                <p className="text-xs text-emerald-900/80 dark:text-emerald-100/80">
                  Terdeteksi: <span className="font-semibold">{lastViolationReason}</span>
                </p>
              )}

              <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-500/12 border border-amber-500/30 rounded-2xl px-3.5 py-2.5 leading-relaxed">
                {warningStrike === 2
                  ? "Ini adalah peringatan terakhir! Jika Anda melakukan pelanggaran sekali lagi (ke-3), ujian akan terkunci dan otomatis terkirim."
                  : "Pelanggaran tercatat oleh sistem. Batas maksimal adalah 3 kali pelanggaran sebelum ujian terkunci dan dikirim otomatis."}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleReturnToExam()}
              className="w-full min-h-[46px] py-3 px-5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold cursor-pointer"
            >
              Kembali ke Ujian
            </button>
          </div>
        </div>
      )}

      {/* Submission Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
              Konfirmasi Pengumpulan Ujian
            </h3>
            <p className="text-sm text-emerald-900/85 dark:text-emerald-100/85 leading-relaxed">
              Anda telah menjawab{" "}
              <span className="font-bold font-mono-tabular">
                {answeredCount} dari {questions.length}
              </span>{" "}
              butir soal. Setelah dikumpulkan, sistem akan langsung menilai soal objektif dan
              menjalankan AI Auto-Grading untuk soal uraian.
            </p>
            {answeredCount < questions.length && (
              <div className="rounded-2xl bg-amber-500/15 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 font-medium">
                Masih ada {questions.length - answeredCount} soal yang belum diisi.
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                onClick={() => void handleSubmitExam()}
                className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                Ya, Kumpulkan Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Grading & Auto-Submit Loading Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-sm w-full p-7 text-center space-y-4">
            {isLockedByCheat ? (
              <ShieldAlert size={34} className="mx-auto text-red-500 animate-pulse" />
            ) : (
              <Loader2 size={34} className="mx-auto text-emerald-600 dark:text-emerald-400 animate-spin" />
            )}
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                {isLockedByCheat
                  ? "Batas Pelanggaran Tercapai — Ujian Terkunci"
                  : "Memproses Penilaian Otomatis"}
              </h3>
              <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 leading-relaxed">
                {isLockedByCheat
                  ? "Pelanggaran ke-3 terdeteksi. Sistem mengunci ujian, mengirim jawaban Anda secara otomatis, dan mencatat pelanggaran untuk ditinjau guru..."
                  : "Sistem sedang menghitung skor objektif, mengevaluasi jawaban uraian dengan AI sesuai rubrik, dan menyusun analisis Tujuan Pembelajaran..."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
