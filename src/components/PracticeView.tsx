import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  AppSettings,
  Question,
  QuestionScoreDetail,
  SubjectConfig,
  TPAnalysisItem,
  TaskSubmission,
  TipeSoal,
} from "../types/cbt";
import {
  buildTPAnalysis,
  getTipeSoalLabel,
  gradeObjectiveQuestion,
  requestAIEssayGrading,
} from "../utils/grading";
import { getQuestionClass, isSameClass, normalizeKelas } from "../utils/classAccess";
import { gradeTaskEssayFallback, scaleQuestionsToTotal100 } from "../utils/raport";
import { selectQuestionsForPackage } from "../utils/questionPackage";
import { getSubjectTheme } from "../utils/subjectThemes";
import { SubjectIcon } from "./SubjectIcon";

interface PracticeViewProps {
  subjects: SubjectConfig[];
  practiceQuestions: Question[];
  studentKelas: string;
  student: {
    id: string;
    nama: string;
    kelas: string;
    noAbsen: number;
  };
  taskSubmissions: TaskSubmission[];
  onSubmitTask: (taskSub: TaskSubmission) => void;
  settings?: AppSettings;
}

export function PracticeView({
  subjects,
  practiceQuestions,
  studentKelas,
  student,
  taskSubmissions,
  onSubmitTask,
  settings,
}: PracticeViewProps) {
  const normalizedStudentKelas = normalizeKelas(studentKelas || student.kelas);
  const classPracticeQuestions = useMemo(
    () =>
      practiceQuestions.filter((q) =>
        isSameClass(getQuestionClass(q, subjects), normalizedStudentKelas)
      ),
    [practiceQuestions, subjects, normalizedStudentKelas]
  );
  const [selectedSubjectName, setSelectedSubjectName] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [aiWarning, setAiWarning] = useState("");
  const [resultDetails, setResultDetails] = useState<QuestionScoreDetail[] | null>(null);
  const [resultTP, setResultTP] = useState<TPAnalysisItem[]>([]);
  const [submittedScore100, setSubmittedScore100] = useState<number | null>(null);

  const studentTaskHistoryBySubject = useMemo(() => {
    const map = new Map<string, TaskSubmission[]>();
    for (const t of taskSubmissions) {
      const isOwner =
        t.studentId === student.id ||
        (t.namaSiswa.trim().toLowerCase() === student.nama.trim().toLowerCase() &&
          isSameClass(t.kelas, normalizedStudentKelas));
      if (!isOwner) continue;
      const existing = map.get(t.mataPelajaran) || [];
      existing.push(t);
      map.set(t.mataPelajaran, existing);
    }
    map.forEach((list, key) => {
      list.sort(
        (a, b) =>
          b.skorAkhir - a.skorAkhir ||
          new Date(b.waktuSelesai).getTime() - new Date(a.waktuSelesai).getTime()
      );
      map.set(key, list);
    });
    return map;
  }, [taskSubmissions, student.id, student.nama, normalizedStudentKelas]);

  const subjectsWithPractice = useMemo(() => {
    const names = Array.from(new Set(classPracticeQuestions.map((q) => q.mataPelajaran)));
    return names.map((nama) => {
      const cfg =
        subjects.find(
          (s) => s.nama === nama && isSameClass(s.kelas || "Kelas V", normalizedStudentKelas)
        ) || subjects.find((s) => s.nama === nama);
      const qs = selectQuestionsForPackage(
        practiceQuestions,
        nama,
        normalizedStudentKelas,
        "latihan",
        subjects,
        settings
      );
      const scaled = scaleQuestionsToTotal100(qs);
      const totalBobot100 = scaled.reduce((acc, q) => acc + q.bobotSkor, 0);
      return {
        nama,
        kode: cfg?.kode || "TGS",
        kktp: cfg?.kktp || 75,
        count: qs.length,
        totalBobot100,
      };
    });
  }, [classPracticeQuestions, practiceQuestions, subjects, normalizedStudentKelas, settings]);

  const activeQuestions = useMemo(() => {
    if (!selectedSubjectName) return [];
    const selected = selectQuestionsForPackage(
      practiceQuestions,
      selectedSubjectName,
      normalizedStudentKelas,
      "latihan",
      subjects,
      settings
    );
    return scaleQuestionsToTotal100(selected);
  }, [practiceQuestions, selectedSubjectName, normalizedStudentKelas, subjects, settings]);

  const activeSubjectInfo = useMemo(
    () => subjectsWithPractice.find((s) => s.nama === selectedSubjectName),
    [subjectsWithPractice, selectedSubjectName]
  );

  const startTask = (subjectName: string) => {
    setSelectedSubjectName(subjectName);
    setCurrentIndex(0);
    setAnswers({});
    setResultDetails(null);
    setResultTP([]);
    setSubmittedScore100(null);
    setAiWarning("");
  };

  const handleToggleCheckbox = (qId: string, opsi: string) => {
    setAnswers((prev) => {
      const curr = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
      const next = curr.includes(opsi) ? curr.filter((x) => x !== opsi) : [...curr, opsi];
      return { ...prev, [qId]: next };
    });
  };

  const handleSubmitTask = async () => {
    if (!selectedSubjectName || activeQuestions.length === 0) return;
    setIsEvaluating(true);
    setAiWarning("");

    const objectiveMap: Record<string, QuestionScoreDetail> = {};
    const essayQs: Question[] = [];

    for (const q of activeQuestions) {
      if (q.tipeSoal === TipeSoal.URAIAN) {
        essayQs.push(q);
      } else {
        objectiveMap[q.id] = gradeObjectiveQuestion(q, answers[q.id]);
      }
    }

    let aiMap: Record<
      string,
      {
        skor: number;
        catatanAI: string;
        statusKualitas: "Sangat Baik" | "Baik" | "Cukup" | "Perlu Perbaikan";
      }
    > = {};

    if (essayQs.length > 0) {
      const aiResp = await requestAIEssayGrading(essayQs, answers);
      aiMap = aiResp.results;
      if (aiResp.aiError || Object.keys(aiMap).length < essayQs.length) {
        setAiWarning(
          "Sebagian jawaban uraian dinilai otomatis menggunakan evaluasi kata kunci dan kelengkapan rubrik Tugas (skala total 100)."
        );
      }
    }

    const details: QuestionScoreDetail[] = activeQuestions.map((q) => {
      if (q.tipeSoal !== TipeSoal.URAIAN) {
        return objectiveMap[q.id];
      }
      const essayAns = typeof answers[q.id] === "string" ? (answers[q.id] as string) : "";
      const aiRes = aiMap[q.id];
      const max = Number(q.bobotSkor) || 0;
      if (aiRes) {
        const skor = Math.round(Math.max(0, Math.min(max, aiRes.skor)) * 10) / 10;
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
          catatanAI: aiRes.catatanAI,
          statusKualitas: aiRes.statusKualitas,
        };
      }

      const fallback = gradeTaskEssayFallback(q, essayAns, max);
      return {
        questionId: q.id,
        tipeSoal: q.tipeSoal,
        kodeTP: q.kodeTP,
        deskripsiTP: q.deskripsiTP,
        jawabanSiswa: essayAns,
        skorDiperoleh: fallback.skor,
        bobotMaksimal: max,
        benar: max > 0 ? fallback.skor / max >= 0.7 : false,
        dinilaiOleh: "sistem",
        catatanAI: fallback.catatanAI,
        statusKualitas: fallback.statusKualitas,
      };
    });

    const totalEarned =
      Math.round(details.reduce((a, b) => a + b.skorDiperoleh, 0) * 10) / 10;
    const totalMax =
      Math.round(details.reduce((a, b) => a + b.bobotMaksimal, 0) * 10) / 10;
    const finalScore =
      totalMax > 0 ? Math.min(100, Math.round((totalEarned / totalMax) * 100)) : 0;
    const kktp = activeSubjectInfo?.kktp || 75;
    const tpAnalysis = buildTPAnalysis(details, kktp);

    const taskSubmission: TaskSubmission = {
      id: `task-${student.id}-${activeSubjectInfo?.kode || "TGS"}-${Date.now()}`,
      studentId: student.id,
      namaSiswa: student.nama,
      kelas: normalizedStudentKelas,
      noAbsen: student.noAbsen,
      mataPelajaran: selectedSubjectName,
      waktuSelesai: new Date().toISOString(),
      skorAkhir: finalScore,
      totalPoinDiperoleh: totalEarned,
      totalPoinMaksimal: totalMax,
      kktp,
      detailJawaban: details,
      analisisTP: tpAnalysis,
    };

    onSubmitTask(taskSubmission);

    setResultDetails(details);
    setResultTP(tpAnalysis);
    setSubmittedScore100(finalScore);
    setIsEvaluating(false);
  };

  // Screen 1: Subject Picker for Tugas
  if (!selectedSubjectName) {
    return (
      <div className="space-y-6">
        <section className="emerald-hero-surface rounded-3xl p-6 md:p-8 text-white">
          <div className="space-y-2">
            <div className="text-xs font-medium text-emerald-200">
              {settings?.labelLatihanMandiri || "TUGAS TERSTRUKTUR · Total Nilai 100"}
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {settings?.judulLatihanMandiri || "Tugas Mata Pelajaran & Pembahasan"}
            </h1>
            <p className="text-sm text-emerald-100/85 max-w-2xl">
              {settings?.deskripsiLatihanMandiri ||
                "Kerjakan tugas terstruktur tiap mata pelajaran dengan total skor 100 poin yang selaras dengan Tujuan Pembelajaran (TP). Nilai tugas otomatis terekam sebagai komponen Nilai Rapor."}
            </p>
          </div>
        </section>

        {subjectsWithPractice.length === 0 ? (
          <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
            <BookOpen size={28} className="mx-auto text-emerald-600/60" />
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
              Belum ada paket soal Tugas untuk {normalizedStudentKelas}.
            </p>
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
              Siswa {normalizedStudentKelas} hanya dapat mengakses soal Tugas khusus{" "}
              {normalizedStudentKelas}. Guru atau Admin dapat menambahkannya di menu Bank Soal &amp; TP.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {subjectsWithPractice.map((item) => {
              const subjTheme = getSubjectTheme(item.nama, item.kode);
              const qs = classPracticeQuestions.filter((q) => q.mataPelajaran === item.nama);
              const pgCount = qs.filter((q) => q.tipeSoal === TipeSoal.PG).length;
              const pgkCount = qs.filter((q) => q.tipeSoal === TipeSoal.PG_KOMPLEKS).length;
              const isianCount = qs.filter((q) => q.tipeSoal === TipeSoal.ISIAN_SINGKAT).length;
              const uraianCount = qs.filter((q) => q.tipeSoal === TipeSoal.URAIAN).length;
              const history = studentTaskHistoryBySubject.get(item.nama) || [];
              const bestTask = history[0] || null;

              return (
                <article
                  key={item.nama}
                  className={`rounded-3xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 ${subjTheme.cardSurface}`}
                >
                  <div className={`h-1.5 w-full ${subjTheme.topBar}`} aria-hidden="true" />
                  <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${subjTheme.iconWrap}`}
                          >
                            <SubjectIcon iconKey={subjTheme.key} size={19} />
                          </div>
                          <div className="min-w-0">
                            <div className={`text-xs font-bold font-mono-tabular ${subjTheme.codeText}`}>
                              {item.kode} · Tugas
                            </div>
                            <div className={`text-[11px] font-semibold ${subjTheme.accentText}`}>
                              Skor Maksimal {item.totalBobot100 || 100} Poin · Nilai Rapor
                            </div>
                          </div>
                        </div>

                        {bestTask && (
                          <div className="text-right shrink-0">
                            <div className={`text-[10px] font-semibold ${subjTheme.statsLabel}`}>
                              Nilai Tugas
                            </div>
                            <div
                              className={`text-base font-extrabold font-mono-tabular ${subjTheme.accentText}`}
                            >
                              {bestTask.skorAkhir}/100
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <h2 className={`text-base font-bold leading-snug ${subjTheme.titleText}`}>
                          {item.nama}
                        </h2>
                        <p className={`mt-1 text-xs leading-relaxed ${subjTheme.descText}`}>
                          Komposisi: {pgCount} Pilihan Ganda, {pgkCount} PG Kompleks, {isianCount}{" "}
                          Isian Singkat, dan {uraianCount} Uraian.
                        </p>
                      </div>

                      <div
                        className={`grid grid-cols-3 gap-2 rounded-xl p-3 text-center ${subjTheme.statsBox}`}
                      >
                        <div>
                          <div className={`text-[11px] font-medium ${subjTheme.statsLabel}`}>
                            JUMLAH SOAL
                          </div>
                          <div className={`text-sm font-bold font-mono-tabular ${subjTheme.statsValue}`}>
                            {item.count} Butir
                          </div>
                        </div>
                        <div>
                          <div className={`text-[11px] font-medium ${subjTheme.statsLabel}`}>
                            TOTAL SKOR
                          </div>
                          <div className={`text-sm font-bold font-mono-tabular ${subjTheme.statsValue}`}>
                            100 Poin
                          </div>
                        </div>
                        <div>
                          <div className={`text-[11px] font-medium ${subjTheme.statsLabel}`}>
                            STATUS
                          </div>
                          <div className={`text-sm font-bold ${subjTheme.accentText}`}>
                            {history.length > 0 ? `${history.length}x Selesai` : "Belum Dikerjakan"}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => startTask(item.nama)}
                      className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer ${subjTheme.primaryBtn}`}
                    >
                      <Play size={15} />
                      <span>{bestTask ? "Kerjakan Ulang Tugas" : "Mulai Kerjakan Tugas"}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Screen 2: Task Result + Pembahasan
  if (resultDetails) {
    const totalEarned =
      Math.round(resultDetails.reduce((a, b) => a + b.skorDiperoleh, 0) * 10) / 10;
    const totalMax =
      Math.round(resultDetails.reduce((a, b) => a + b.bobotMaksimal, 0) * 10) / 10;
    const finalScore =
      submittedScore100 !== null
        ? submittedScore100
        : totalMax > 0
        ? Math.min(100, Math.round((totalEarned / totalMax) * 100))
        : 0;
    const tpTercapai = resultTP.filter((t) => t.tercapai);
    const tpBelum = resultTP.filter((t) => !t.tercapai);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedSubjectName(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
          >
            <ArrowLeft size={16} />
            <span>Pilih Mapel Tugas Lain</span>
          </button>

          <button
            type="button"
            onClick={() => startTask(selectedSubjectName)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
          >
            <RotateCcw size={15} />
            <span>Kerjakan Ulang Tugas</span>
          </button>
        </div>

        {aiWarning && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
            {aiWarning}
          </div>
        )}

        <section className="emerald-hero-surface rounded-3xl p-6 md:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="text-xs font-medium text-emerald-200 inline-flex items-center gap-1.5">
              <ClipboardCheck size={14} />
              <span>Hasil Tugas · {selectedSubjectName}</span>
            </div>
            <h2 className="text-2xl font-extrabold mt-1">
              {finalScore >= (activeSubjectInfo?.kktp || 75)
                ? "Tugas Selesai dengan Baik!"
                : "Tugas Tersimpan — Pelajari Pembahasan"}
            </h2>
            <p className="text-xs text-emerald-100/85 mt-1">
              Nilai Tugas (total 100) sudah terekam dan otomatis menjadi komponen perhitungan Nilai Rapor.
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 border border-white/20 px-6 py-4 text-right shrink-0">
            <div className="text-xs text-emerald-200">Nilai Tugas</div>
            <div className="text-3xl font-extrabold font-mono-tabular">
              {finalScore}
              <span className="text-sm font-normal text-emerald-200/80">/100</span>
            </div>
            <div className="text-xs font-mono-tabular text-emerald-100/80">
              {totalEarned} / {totalMax} Poin
            </div>
          </div>
        </section>

        {/* Two-Box Analisis TP */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-3xl liquid-glass border-emerald-500/30 bg-emerald-50/75 dark:bg-emerald-950/45 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-sm text-emerald-900 dark:text-emerald-100">
                  TP Sudah Tercapai
                </h3>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                {tpTercapai.length} TP
              </span>
            </div>
            {tpTercapai.length === 0 ? (
              <p className="py-4 text-xs text-emerald-800/70 dark:text-emerald-200/70">
                Belum ada TP yang melampaui ambang batas pada tugas ini.
              </p>
            ) : (
              <ul className="divide-y divide-emerald-500/15 mt-2">
                {tpTercapai.map((tp) => (
                  <li key={tp.kodeTP} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                        {tp.kodeTP}
                      </div>
                      <p className="text-xs text-emerald-950 dark:text-emerald-50 mt-0.5">
                        {tp.deskripsiTP}
                      </p>
                    </div>
                    <span className="text-xs font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                      {tp.persentase}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-3xl liquid-glass border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/25 p-5">
            <div className="flex items-center justify-between pb-3 border-b border-amber-500/20">
              <div className="flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400" />
                <h3 className="font-bold text-sm text-amber-950 dark:text-amber-100">
                  TP Belum Tercapai / Perlu Bimbingan
                </h3>
              </div>
              <span className="text-xs font-mono-tabular font-semibold text-amber-700 dark:text-amber-300">
                {tpBelum.length} TP
              </span>
            </div>
            {tpBelum.length === 0 ? (
              <p className="py-4 text-xs text-emerald-800 dark:text-emerald-200">
                Hebat! Semua TP pada tugas ini sudah kamu kuasai.
              </p>
            ) : (
              <ul className="divide-y divide-amber-500/15 mt-2">
                {tpBelum.map((tp) => (
                  <li key={tp.kodeTP} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold font-mono-tabular text-red-700 dark:text-amber-300">
                        {tp.kodeTP}
                      </div>
                      <p className="text-xs text-amber-950 dark:text-amber-50 mt-0.5">
                        {tp.deskripsiTP}
                      </p>
                    </div>
                    <span className="text-xs font-bold font-mono-tabular text-red-700 dark:text-red-300">
                      {tp.persentase}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Pembahasan & Kunci Jawaban */}
        <section className="liquid-glass rounded-3xl p-6 space-y-4">
          <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
            Kunci Jawaban & Pembahasan Tugas
          </h3>

          <div className="divide-y divide-emerald-500/15">
            {resultDetails.map((d, idx) => {
              const q = activeQuestions.find((item) => item.id === d.questionId);
              if (!q) return null;
              const studentAns = Array.isArray(d.jawabanSiswa)
                ? d.jawabanSiswa.join("\n") || "Tidak dijawab"
                : d.jawabanSiswa || "Tidak dijawab";
              const keyFormatted = Array.isArray(q.kunciJawaban)
                ? q.kunciJawaban.join("\n")
                : q.kunciJawaban;

              return (
                <div key={q.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-emerald-800/75 dark:text-emerald-200/75">
                      Soal {idx + 1} · {getTipeSoalLabel(q.tipeSoal)} · {q.kodeTP}
                      {q.tingkatKesulitan ? ` · ${q.tingkatKesulitan}` : ""}
                    </span>
                    <span className="font-mono-tabular font-bold inline-flex items-center gap-1">
                      {d.skorDiperoleh >= d.bobotMaksimal ? (
                        <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                          <CheckCircle2 size={14} /> {d.skorDiperoleh}/{d.bobotMaksimal} Poin
                        </span>
                      ) : d.skorDiperoleh > 0 ? (
                        <span className="text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                          <Sparkles size={14} /> {d.skorDiperoleh}/{d.bobotMaksimal} Poin
                        </span>
                      ) : (
                        <span className="text-red-700 dark:text-red-300 inline-flex items-center gap-1">
                          <XCircle size={14} /> {d.skorDiperoleh}/{d.bobotMaksimal} Poin
                        </span>
                      )}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                    {q.pertanyaan}
                  </p>

                  {q.gambarUrl && (
                    <div>
                      <img
                        src={q.gambarUrl}
                        alt={q.gambarAlt || `Ilustrasi soal ${q.kodeTP}`}
                        className="max-h-60 max-w-full rounded-2xl border border-emerald-900/10 dark:border-white/12 bg-white/85 dark:bg-emerald-950/50 object-contain p-1.5"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-500/15 p-3">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-200 block mb-1">
                        Jawaban Kamu:
                      </span>
                      <span className="text-emerald-950 dark:text-emerald-50 block leading-relaxed whitespace-pre-wrap break-words">
                        {studentAns}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-200 block mb-1">
                        Kunci Jawaban:
                      </span>
                      <span className="text-emerald-950 dark:text-emerald-50 block leading-relaxed whitespace-pre-wrap break-words">
                        {keyFormatted}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-emerald-800/85 dark:text-emerald-200/85 bg-emerald-950/5 dark:bg-emerald-900/30 rounded-xl px-3.5 py-2.5">
                    <span className="font-semibold">Pembahasan / Rubrik: </span>
                    <span className="whitespace-pre-wrap break-words leading-relaxed">{q.rubrik}</span>
                    {d.catatanAI && (
                      <div className="mt-1.5 pt-1.5 border-t border-emerald-500/15 flex items-start gap-1.5">
                        <Sparkles size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">
                          <strong className="font-semibold">Evaluasi Otomatis: </strong>
                          <span className="whitespace-pre-wrap break-words">{d.catatanAI}</span>
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // Screen 3: Interactive Task Runner (Total 100 Poin)
  const currentQ = activeQuestions[currentIndex];
  const answeredCount = activeQuestions.filter((q) => {
    const val = answers[q.id];
    return Array.isArray(val) ? val.length > 0 : typeof val === "string" && val.trim().length > 0;
  }).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSelectedSubjectName(null)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl liquid-glass text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
        >
          <ArrowLeft size={15} />
          <span>Keluar Tugas</span>
        </button>

        <div className="text-xs font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-200">
          Terjawab {answeredCount} / {activeQuestions.length} Soal · Tugas{" "}
          {selectedSubjectName} (Total 100 Poin)
        </div>
      </div>

      {currentQ && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-8 liquid-glass-strong rounded-3xl p-5 sm:p-6 md:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-500/15 text-xs">
              <div className="font-medium text-emerald-800/80 dark:text-emerald-200/80">
                Soal {currentIndex + 1} dari {activeQuestions.length} ·{" "}
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  {getTipeSoalLabel(currentQ.tipeSoal)}
                </span>{" "}
                · <span className="font-mono-tabular">{currentQ.kodeTP}</span>
                {currentQ.tingkatKesulitan ? ` · ${currentQ.tingkatKesulitan}` : ""}
              </div>
              <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                Bobot {currentQ.bobotSkor} / 100 Poin
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 whitespace-pre-line">
                TP: {currentQ.deskripsiTP}
              </p>
              <h2 className="text-base md:text-lg font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                {currentQ.pertanyaan}
              </h2>
              {currentQ.gambarUrl && (
                <div className="pt-1.5">
                  <img
                    src={currentQ.gambarUrl}
                    alt={currentQ.gambarAlt || `Ilustrasi soal ${currentIndex + 1}`}
                    className="max-h-72 max-w-full rounded-2xl border border-emerald-900/10 dark:border-white/12 bg-white/85 dark:bg-emerald-950/50 object-contain p-2"
                  />
                </div>
              )}
            </div>

            {currentQ.tipeSoal === TipeSoal.PG && (
              <div className="space-y-2.5">
                {currentQ.opsiJawaban.map((opsi, idx) => {
                  const selected = answers[currentQ.id] === opsi;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setAnswers((p) => ({ ...p, [currentQ.id]: opsi }))}
                      className={`w-full min-h-[46px] text-left px-4 py-3 rounded-2xl border flex items-start gap-3 cursor-pointer ${
                        selected
                          ? "bg-emerald-600/12 border-emerald-600 ring-1 ring-emerald-500/30 text-emerald-950 dark:text-emerald-50"
                          : "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/10 dark:border-white/10 hover:border-emerald-500/45 text-emerald-900 dark:text-emerald-100"
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg shrink-0 flex items-center justify-center text-xs font-bold font-mono-tabular ${
                          selected
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-950/10 dark:bg-emerald-900/60"
                        }`}
                      >
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span className="text-sm leading-relaxed whitespace-pre-wrap break-words text-left">
                        {opsi}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQ.tipeSoal === TipeSoal.PG_KOMPLEKS && (
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Pilih lebih dari satu jawaban yang benar:
                </p>
                {currentQ.opsiJawaban.map((opsi, idx) => {
                  const arr = Array.isArray(answers[currentQ.id])
                    ? (answers[currentQ.id] as string[])
                    : [];
                  const checked = arr.includes(opsi);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleToggleCheckbox(currentQ.id, opsi)}
                      className={`w-full min-h-[46px] text-left px-4 py-3 rounded-2xl border flex items-start gap-3 cursor-pointer ${
                        checked
                          ? "bg-emerald-600/12 border-emerald-600 ring-1 ring-emerald-500/30 text-emerald-950 dark:text-emerald-50"
                          : "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/10 dark:border-white/10 hover:border-emerald-500/45 text-emerald-900 dark:text-emerald-100"
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 mt-0.5 ${
                          checked
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "border-emerald-600/35 bg-white dark:bg-emerald-950"
                        }`}
                      >
                        {checked && <Check size={13} />}
                      </span>
                      <span className="text-sm leading-relaxed whitespace-pre-wrap break-words text-left">
                        {opsi}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {currentQ.tipeSoal === TipeSoal.ISIAN_SINGKAT && (
              <input
                type="text"
                value={typeof answers[currentQ.id] === "string" ? (answers[currentQ.id] as string) : ""}
                onChange={(e) => setAnswers((p) => ({ ...p, [currentQ.id]: e.target.value }))}
                placeholder="Ketik jawaban singkat Anda di sini..."
                className="w-full min-h-[46px] px-4 py-3 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            )}

            {currentQ.tipeSoal === TipeSoal.URAIAN && (
              <textarea
                rows={5}
                value={typeof answers[currentQ.id] === "string" ? (answers[currentQ.id] as string) : ""}
                onChange={(e) => setAnswers((p) => ({ ...p, [currentQ.id]: e.target.value }))}
                placeholder="Tuliskan jawaban uraian Anda secara lengkap untuk dinilai..."
                className="w-full px-4 py-3 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 leading-relaxed whitespace-pre-wrap"
              />
            )}

            <div className="pt-3 border-t border-emerald-500/15 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft size={16} />
                <span>Sebelumnya</span>
              </button>

              {currentIndex < activeQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(activeQuestions.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <span>Berikutnya</span>
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isEvaluating}
                  onClick={() => void handleSubmitTask()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isEvaluating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                  <span>{isEvaluating ? "Menilai..." : "Periksa & Nilai Tugas"}</span>
                </button>
              )}
            </div>
          </section>

          <aside className="lg:col-span-4 liquid-glass rounded-3xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
              Nomor Soal Tugas
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {activeQuestions.map((q, idx) => {
                const ans = answers[q.id];
                const done = Array.isArray(ans)
                  ? ans.length > 0
                  : typeof ans === "string" && ans.trim().length > 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-11 rounded-2xl border font-mono-tabular text-xs font-bold cursor-pointer ${
                      done
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "bg-[#f4f9f6] dark:bg-[#0d221c] border-emerald-900/12 dark:border-white/12 text-emerald-900 dark:text-emerald-100"
                    } ${idx === currentIndex ? "ring-2 ring-emerald-400" : ""}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={isEvaluating}
              onClick={() => void handleSubmitTask()}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isEvaluating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              <span>{isEvaluating ? "Memeriksa Jawaban..." : "Kumpulkan & Nilai Tugas"}</span>
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
