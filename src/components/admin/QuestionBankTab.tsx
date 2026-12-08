import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Edit3,
  Image as ImageIcon,
  Layers,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  AppSettings,
  Question,
  QuestionPackageRule,
  SubjectConfig,
  TipeSoal,
} from "../../types/cbt";
import { getTipeSoalLabel } from "../../utils/grading";
import {
  getQuestionClass,
  getSubjectClass,
  isSameClass,
  normalizeKelas,
  STANDARD_CLASSES,
} from "../../utils/classAccess";
import { REMEDIAL_QUESTION_COUNT } from "../../utils/remedial";
import {
  ALL_QUESTION_TYPES,
  compressQuestionImageFile,
  makeQuestionPackageKey,
  resolveQuestionPackageRule,
} from "../../utils/questionPackage";

export type QuestionBankTarget = "ujian" | "latihan" | "remidial";

interface QuestionBankTabProps {
  subjects: SubjectConfig[];
  questions: Question[];
  practiceQuestions: Question[];
  remedialQuestions: Question[];
  settings?: AppSettings;
  onUpdatePackageRule?: (
    mataPelajaran: string,
    kelas: string,
    mode: QuestionBankTarget,
    rule: QuestionPackageRule | null
  ) => void;
  onSaveQuestion: (question: Question, target: QuestionBankTarget) => void;
  onDeleteQuestion: (id: string, target: QuestionBankTarget) => void;
}

const EMPTY_FORM = (defaultSubject: string, defaultKelas = "Kelas V"): Question => ({
  id: "",
  mataPelajaran: defaultSubject,
  kelas: defaultKelas,
  tipeSoal: TipeSoal.PG,
  kodeTP: "TP 1",
  deskripsiTP: "",
  tingkatKesulitan: "Sedang",
  pertanyaan: "",
  gambarUrl: "",
  gambarAlt: "",
  opsiJawaban: ["Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D"],
  kunciJawaban: "Pilihan A",
  rubrik: "",
  bobotSkor: 1,
});

const MODE_LABELS: Record<QuestionBankTarget, string> = {
  ujian: "Ujian Utama",
  latihan: "Tugas",
  remidial: "Remidial",
};

export function QuestionBankTab({
  subjects,
  questions,
  practiceQuestions,
  remedialQuestions,
  settings,
  onUpdatePackageRule,
  onSaveQuestion,
  onDeleteQuestion,
}: QuestionBankTabProps) {
  const [bankMode, setBankMode] = useState<QuestionBankTarget>("ujian");
  const [filterSubject, setFilterSubject] = useState<string>("ALL");
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [formError, setFormError] = useState("");
  const [imageUploadBusy, setImageUploadBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  // Pengaturan Paket Soal (Jumlah & Bentuk Soal per Mapel/Kelas/Mode)
  const [packageConfigOpen, setPackageConfigOpen] = useState(false);
  const [configSubjectId, setConfigSubjectId] = useState<string>(subjects[0]?.id || "");
  const [usePerTypeQuota, setUsePerTypeQuota] = useState(false);
  const [draftShapes, setDraftShapes] = useState<TipeSoal[]>(ALL_QUESTION_TYPES);
  const [draftTotalCount, setDraftTotalCount] = useState<string>("");
  const [draftQuotas, setDraftQuotas] = useState<Partial<Record<TipeSoal, number>>>({});
  const [ruleFeedback, setRuleFeedback] = useState("");

  const activeSourceList =
    bankMode === "ujian"
      ? questions
      : bankMode === "latihan"
      ? practiceQuestions
      : remedialQuestions;

  const selectedConfigSubject = useMemo(() => {
    const direct = subjects.find((s) => s.id === configSubjectId);
    if (direct) return direct;
    if (filterSubject !== "ALL") {
      const byFilter = subjects.find(
        (s) =>
          s.nama === filterSubject &&
          (filterClass === "ALL" || isSameClass(getSubjectClass(s), filterClass))
      );
      if (byFilter) return byFilter;
    }
    return subjects[0];
  }, [subjects, configSubjectId, filterSubject, filterClass]);

  // Sinkronkan filter ke pilihan mapel konfigurasi saat user memilih filter spesifik
  useEffect(() => {
    if (filterSubject !== "ALL") {
      const matched = subjects.find(
        (s) =>
          s.nama === filterSubject &&
          (filterClass === "ALL" || isSameClass(getSubjectClass(s), filterClass))
      );
      if (matched) {
        setConfigSubjectId(matched.id);
      }
    }
  }, [filterSubject, filterClass, subjects]);

  const selectedConfigKelas = selectedConfigSubject
    ? getSubjectClass(selectedConfigSubject)
    : "Kelas V";

  const savedRuleForSelection = useMemo(() => {
    if (!selectedConfigSubject) return undefined;
    return resolveQuestionPackageRule(
      settings,
      selectedConfigSubject.nama,
      selectedConfigKelas,
      bankMode
    );
  }, [settings, selectedConfigSubject, selectedConfigKelas, bankMode]);

  // Muat aturan tersimpan ke form draft setiap kali mapel/kelas/mode berubah
  useEffect(() => {
    const rule = savedRuleForSelection;
    setDraftShapes(
      rule?.bentukSoal && rule.bentukSoal.length > 0 ? rule.bentukSoal : ALL_QUESTION_TYPES
    );
    const hasQuota = Boolean(
      rule?.kuotaPerBentuk &&
        Object.values(rule.kuotaPerBentuk).some((n) => (n ?? 0) > 0)
    );
    setUsePerTypeQuota(hasQuota);
    setDraftQuotas(rule?.kuotaPerBentuk ? { ...rule.kuotaPerBentuk } : {});
    setDraftTotalCount(
      rule?.jumlahSoal && rule.jumlahSoal > 0 ? String(rule.jumlahSoal) : ""
    );
    setRuleFeedback("");
  }, [savedRuleForSelection, selectedConfigSubject?.id, bankMode]);

  const bankStockStats = useMemo(() => {
    const counts: Record<TipeSoal, number> = {
      [TipeSoal.PG]: 0,
      [TipeSoal.PG_KOMPLEKS]: 0,
      [TipeSoal.ISIAN_SINGKAT]: 0,
      [TipeSoal.URAIAN]: 0,
    };
    if (!selectedConfigSubject) {
      return { total: 0, counts };
    }
    const items = activeSourceList.filter(
      (q) =>
        q.mataPelajaran === selectedConfigSubject.nama &&
        isSameClass(getQuestionClass(q, subjects), selectedConfigKelas)
    );
    for (const q of items) {
      counts[q.tipeSoal] = (counts[q.tipeSoal] || 0) + 1;
    }
    return { total: items.length, counts };
  }, [activeSourceList, selectedConfigSubject, selectedConfigKelas, subjects]);

  const configuredRuleSummaries = useMemo(() => {
    const map = settings?.pengaturanPaketSoal;
    if (!map) return [];
    const list: Array<{
      key: string;
      subject: SubjectConfig;
      mode: QuestionBankTarget;
      rule: QuestionPackageRule;
    }> = [];
    for (const s of subjects) {
      const sKelas = getSubjectClass(s);
      for (const mode of ["ujian", "latihan", "remidial"] as QuestionBankTarget[]) {
        const key = makeQuestionPackageKey(s.nama, sKelas, mode);
        const rule = map[key];
        if (rule) {
          list.push({ key, subject: s, mode, rule });
        }
      }
    }
    return list;
  }, [settings?.pengaturanPaketSoal, subjects]);

  const remedialCountMismatchSubjects = useMemo(() => {
    if (bankMode !== "remidial") return [];
    return subjects
      .map((s) => {
        const sClass = getSubjectClass(s);
        const rule = resolveQuestionPackageRule(settings, s.nama, sClass, "remidial");
        const targetCount =
          rule?.kuotaPerBentuk &&
          Object.values(rule.kuotaPerBentuk).some((n) => (n ?? 0) > 0)
            ? Object.values(rule.kuotaPerBentuk).reduce((acc, n) => acc + (n || 0), 0)
            : rule?.jumlahSoal && rule.jumlahSoal > 0
            ? rule.jumlahSoal
            : REMEDIAL_QUESTION_COUNT;
        const count = remedialQuestions.filter(
          (q) =>
            q.mataPelajaran === s.nama &&
            isSameClass(getQuestionClass(q, subjects), sClass)
        ).length;
        return { subject: s, count, targetCount };
      })
      .filter((item) => item.count < item.targetCount);
  }, [bankMode, subjects, remedialQuestions, settings]);

  const filteredQuestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeSourceList.filter((item) => {
      if (filterSubject !== "ALL" && item.mataPelajaran !== filterSubject) return false;
      if (
        filterClass !== "ALL" &&
        getQuestionClass(item, subjects) !== filterClass
      ) {
        return false;
      }
      if (filterType !== "ALL" && item.tipeSoal !== filterType) return false;
      if (
        q &&
        !item.pertanyaan.toLowerCase().includes(q) &&
        !item.kodeTP.toLowerCase().includes(q) &&
        !item.deskripsiTP.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeSourceList, filterSubject, filterClass, filterType, searchTerm, subjects]);

  const handleToggleDraftShape = (tipe: TipeSoal) => {
    setDraftShapes((prev) => {
      if (prev.includes(tipe)) {
        if (prev.length <= 1) return prev; // Minimal 1 bentuk soal aktif
        return prev.filter((t) => t !== tipe);
      }
      return ALL_QUESTION_TYPES.filter((t) => prev.includes(t) || t === tipe);
    });
  };

  const handleSavePackageRule = () => {
    if (!selectedConfigSubject || !onUpdatePackageRule) return;
    const isAllShapes = draftShapes.length === ALL_QUESTION_TYPES.length;
    const rule: QuestionPackageRule = {};

    if (!isAllShapes) {
      rule.bentukSoal = draftShapes;
    }

    if (usePerTypeQuota) {
      const cleanedQuotas: Partial<Record<TipeSoal, number>> = {};
      let sum = 0;
      for (const tipe of draftShapes) {
        const val = Math.max(0, Math.round(Number(draftQuotas[tipe] || 0)));
        if (val > 0) {
          cleanedQuotas[tipe] = val;
          sum += val;
        }
      }
      if (sum > 0) {
        rule.kuotaPerBentuk = cleanedQuotas;
        rule.jumlahSoal = sum;
      }
    } else {
      const parsedTotal = Math.max(0, Math.round(Number(draftTotalCount || 0)));
      if (parsedTotal > 0) {
        rule.jumlahSoal = parsedTotal;
      }
    }

    const hasRuleData =
      rule.jumlahSoal !== undefined ||
      (rule.bentukSoal && rule.bentukSoal.length > 0) ||
      rule.kuotaPerBentuk !== undefined;

    onUpdatePackageRule(
      selectedConfigSubject.nama,
      selectedConfigKelas,
      bankMode,
      hasRuleData ? rule : null
    );
    setRuleFeedback(
      hasRuleData
        ? `Pengaturan ${MODE_LABELS[bankMode]} untuk ${selectedConfigSubject.nama} (${selectedConfigKelas}) disimpan.`
        : `Pengaturan dikembalikan ke default.`
    );
  };

  const handleResetPackageRule = () => {
    if (!selectedConfigSubject || !onUpdatePackageRule) return;
    onUpdatePackageRule(selectedConfigSubject.nama, selectedConfigKelas, bankMode, null);
    setDraftShapes(ALL_QUESTION_TYPES);
    setUsePerTypeQuota(false);
    setDraftQuotas({});
    setDraftTotalCount("");
    setRuleFeedback(
      `Pengaturan ${MODE_LABELS[bankMode]} ${selectedConfigSubject.nama} direset ke bawaan.`
    );
  };

  const openCreateModal = () => {
    const defaultSubj =
      filterSubject !== "ALL"
        ? filterSubject
        : subjects[0]?.nama || "Pendidikan Pancasila dan Kewarganegaraan";
    const matchedSubj = subjects.find((s) => s.nama === defaultSubj);
    const defaultKelas =
      filterClass !== "ALL"
        ? filterClass
        : normalizeKelas(matchedSubj?.kelas);
    setEditingQuestion(EMPTY_FORM(defaultSubj, defaultKelas));
    setFormError("");
    setImageError("");
  };

  const openEditModal = (q: Question) => {
    const cloned = structuredClone(q);
    cloned.kelas = getQuestionClass(cloned, subjects);
    setEditingQuestion(cloned);
    setFormError("");
    setImageError("");
  };

  const handleQuestionImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editingQuestion) return;
    setImageError("");
    setImageUploadBusy(true);
    try {
      const compressedUrl = await compressQuestionImageFile(file);
      setEditingQuestion((prev) =>
        prev
          ? {
              ...prev,
              gambarUrl: compressedUrl,
              gambarAlt: prev.gambarAlt || file.name.replace(/\.[^.]+$/, ""),
            }
          : prev
      );
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Gagal memproses file gambar."
      );
    } finally {
      setImageUploadBusy(false);
    }
  };

  const handleTypeChange = (nextType: TipeSoal) => {
    if (!editingQuestion) return;
    if (nextType === TipeSoal.PG) {
      const opts =
        editingQuestion.opsiJawaban.length >= 2
          ? editingQuestion.opsiJawaban
          : ["Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D"];
      setEditingQuestion({
        ...editingQuestion,
        tipeSoal: nextType,
        opsiJawaban: opts,
        kunciJawaban: opts[0] || "",
      });
    } else if (nextType === TipeSoal.PG_KOMPLEKS) {
      const opts =
        editingQuestion.opsiJawaban.length >= 2
          ? editingQuestion.opsiJawaban
          : ["Pernyataan 1", "Pernyataan 2", "Pernyataan 3", "Pernyataan 4"];
      setEditingQuestion({
        ...editingQuestion,
        tipeSoal: nextType,
        opsiJawaban: opts,
        kunciJawaban: [opts[0]],
      });
    } else {
      setEditingQuestion({
        ...editingQuestion,
        tipeSoal: nextType,
        opsiJawaban: [],
        kunciJawaban: "",
      });
    }
  };

  const normalizeLineBreaks = (value: string) => value.replace(/\r\n?/g, "\n");

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;

    if (!editingQuestion.mataPelajaran.trim()) {
      setFormError("Mata pelajaran wajib dipilih.");
      return;
    }
    if (!editingQuestion.kodeTP.trim() || !editingQuestion.deskripsiTP.trim()) {
      setFormError("Kode TP dan Deskripsi Tujuan Pembelajaran wajib diisi.");
      return;
    }
    if (!editingQuestion.pertanyaan.trim()) {
      setFormError("Teks pertanyaan wajib diisi.");
      return;
    }
    if (editingQuestion.bobotSkor <= 0) {
      setFormError("Bobot skor harus lebih besar dari 0.");
      return;
    }

    const normalizedPertanyaan = normalizeLineBreaks(editingQuestion.pertanyaan);
    const normalizedRubrik = normalizeLineBreaks(editingQuestion.rubrik);
    let normalizedOptions: string[] = [];
    let normalizedKey: string | string[] = "";

    if (editingQuestion.tipeSoal === TipeSoal.PG) {
      const cleanOpts = editingQuestion.opsiJawaban
        .map((o) => normalizeLineBreaks(o))
        .filter((o) => o.trim().length > 0);
      if (cleanOpts.length < 2) {
        setFormError("Pilihan Ganda minimal memiliki 2 opsi jawaban.");
        return;
      }
      const rawKey =
        typeof editingQuestion.kunciJawaban === "string"
          ? normalizeLineBreaks(editingQuestion.kunciJawaban)
          : "";
      const matchedKey =
        cleanOpts.find((o) => o === rawKey) ??
        cleanOpts.find((o) => o.trim() === rawKey.trim());
      if (!matchedKey) {
        setFormError("Pilih salah satu opsi sebagai Kunci Jawaban.");
        return;
      }
      normalizedOptions = cleanOpts;
      normalizedKey = matchedKey;
    } else if (editingQuestion.tipeSoal === TipeSoal.PG_KOMPLEKS) {
      const cleanOpts = editingQuestion.opsiJawaban
        .map((o) => normalizeLineBreaks(o))
        .filter((o) => o.trim().length > 0);
      const rawKeys = Array.isArray(editingQuestion.kunciJawaban)
        ? editingQuestion.kunciJawaban.map((k) => normalizeLineBreaks(k))
        : [];
      const matchedKeys = rawKeys
        .map(
          (k) =>
            cleanOpts.find((o) => o === k) ?? cleanOpts.find((o) => o.trim() === k.trim())
        )
        .filter((v): v is string => Boolean(v));
      const uniqueKeys = Array.from(new Set(matchedKeys));
      if (cleanOpts.length < 2 || uniqueKeys.length === 0) {
        setFormError("PG Kompleks minimal memiliki 2 opsi dan 1 kunci jawaban tercentang.");
        return;
      }
      normalizedOptions = cleanOpts;
      normalizedKey = uniqueKeys;
    } else if (editingQuestion.tipeSoal === TipeSoal.ISIAN_SINGKAT) {
      const rawKey = normalizeLineBreaks(String(editingQuestion.kunciJawaban || ""));
      if (!rawKey.trim()) {
        setFormError("Kunci jawaban Isian Singkat wajib diisi.");
        return;
      }
      normalizedKey = rawKey;
    } else if (editingQuestion.tipeSoal === TipeSoal.URAIAN) {
      if (!normalizedRubrik.trim()) {
        setFormError("Pedoman penskoran / Rubrik wajib diisi agar AI Auto-Grading dapat menilai akurat.");
        return;
      }
      normalizedKey = normalizeLineBreaks(String(editingQuestion.kunciJawaban || ""));
    }

    const cleanImageUrl = (editingQuestion.gambarUrl || "").trim();
    const cleanImageAlt = (editingQuestion.gambarAlt || "").trim();

    const finalQuestion: Question = {
      ...editingQuestion,
      kelas: normalizeKelas(editingQuestion.kelas),
      id:
        editingQuestion.id ||
        `${bankMode === "remidial" ? "rem" : "q"}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
      pertanyaan: normalizedPertanyaan,
      ...(cleanImageUrl ? { gambarUrl: cleanImageUrl } : { gambarUrl: undefined }),
      ...(cleanImageUrl && cleanImageAlt ? { gambarAlt: cleanImageAlt } : { gambarAlt: undefined }),
      opsiJawaban: normalizedOptions,
      kunciJawaban: normalizedKey,
      rubrik: normalizedRubrik,
    };

    onSaveQuestion(finalQuestion, bankMode);
    setEditingQuestion(null);
  };

  const effectiveQuotaTotal = useMemo(() => {
    if (usePerTypeQuota) {
      return draftShapes.reduce(
        (sum, t) => sum + Math.max(0, Math.round(Number(draftQuotas[t] || 0))),
        0
      );
    }
    return Math.max(0, Math.round(Number(draftTotalCount || 0)));
  }, [usePerTypeQuota, draftShapes, draftQuotas, draftTotalCount]);

  const availableInDraftShapes = useMemo(
    () => draftShapes.reduce((sum, t) => sum + (bankStockStats.counts[t] || 0), 0),
    [draftShapes, bankStockStats.counts]
  );

  return (
    <div className="space-y-5">
      {/* Header + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
            Bank Soal &amp; Tujuan Pembelajaran (TP)
          </h2>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Kelola butir soal bergambar, jumlah soal tampil, dan bentuk soal untuk Ujian Utama, Tugas, maupun Remidial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onUpdatePackageRule && (
            <button
              type="button"
              onClick={() => setPackageConfigOpen((v) => !v)}
              className={`inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                packageConfigOpen
                  ? "bg-emerald-950 text-white border-emerald-950 dark:bg-emerald-500 dark:text-emerald-950 dark:border-emerald-500"
                  : "liquid-glass border-emerald-900/12 dark:border-white/15 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10"
              }`}
            >
              <SlidersHorizontal size={15} />
              <span>Atur Jumlah &amp; Bentuk Soal</span>
              {configuredRuleSummaries.length > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-80">
                  ({configuredRuleSummaries.length})
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Plus size={16} />
            <span>
              {bankMode === "ujian"
                ? "Tambah Soal Ujian"
                : bankMode === "latihan"
                ? "Tambah Soal Tugas"
                : "Tambah Soal Remidial"}
            </span>
          </button>
        </div>
      </div>

      {/* Mode Switcher: Ujian Resmi vs Tugas vs Remidial */}
      <div className="inline-flex flex-wrap p-1.5 rounded-2xl bg-emerald-950/6 dark:bg-emerald-950/50 border border-emerald-600/15 gap-1">
        <button
          type="button"
          onClick={() => setBankMode("ujian")}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            bankMode === "ujian"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
          }`}
        >
          Soal Ujian Resmi ({questions.length})
        </button>
        <button
          type="button"
          onClick={() => setBankMode("latihan")}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            bankMode === "latihan"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
          }`}
        >
          Soal Tugas ({practiceQuestions.length})
        </button>
        <button
          type="button"
          onClick={() => setBankMode("remidial")}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            bankMode === "remidial"
              ? "bg-amber-600 text-white shadow-sm"
              : "text-emerald-900/75 dark:text-emerald-100/75 hover:text-emerald-950 dark:hover:text-white"
          }`}
        >
          Soal Remidial ({remedialQuestions.length})
        </button>
      </div>

      {/* Clean & Modern Package Configurator Panel (Jumlah & Bentuk Soal) */}
      {packageConfigOpen && onUpdatePackageRule && selectedConfigSubject && (
        <section className="liquid-glass-strong rounded-3xl p-5 sm:p-6 space-y-5 border border-emerald-600/20">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-emerald-500/15">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Layers size={18} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-emerald-50">
                  Pengaturan Paket {MODE_LABELS[bankMode]}
                </h3>
                <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                  Tentukan jumlah soal dan bentuk soal yang ditampilkan kepada siswa untuk tiap mata pelajaran.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPackageConfigOpen(false)}
              className="p-2 rounded-xl hover:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 cursor-pointer"
              aria-label="Tutup pengaturan paket soal"
            >
              <X size={16} />
            </button>
          </div>

          {/* Target Selector Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="block text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                Mata Pelajaran &amp; Kelas
              </label>
              <select
                value={selectedConfigSubject.id}
                onChange={(e) => setConfigSubjectId(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm font-medium text-emerald-950 dark:text-emerald-50"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama} ({getSubjectClass(s)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                Mode Paket Soal
              </label>
              <div className="grid grid-cols-3 p-1 rounded-2xl bg-emerald-950/6 dark:bg-emerald-950/50 border border-emerald-600/15 gap-1">
                {(["ujian", "latihan", "remidial"] as QuestionBankTarget[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBankMode(mode)}
                    className={`min-h-[34px] px-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      bankMode === mode
                        ? mode === "remidial"
                          ? "bg-amber-600 text-white"
                          : "bg-emerald-600 text-white"
                        : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
                    }`}
                  >
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-3 text-xs font-mono-tabular text-emerald-800/80 dark:text-emerald-200/80 md:text-right pb-2">
              Stok bank:{" "}
              <strong className="text-emerald-950 dark:text-emerald-50">
                {bankStockStats.total} soal
              </strong>
            </div>
          </div>

          {/* Bentuk Soal Selection */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                Bentuk Soal yang Diaktifkan
              </span>
              <span className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                Minimal 1 bentuk soal harus aktif
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {ALL_QUESTION_TYPES.map((tipe) => {
                const active = draftShapes.includes(tipe);
                const stockCount = bankStockStats.counts[tipe] || 0;
                return (
                  <button
                    key={tipe}
                    type="button"
                    onClick={() => handleToggleDraftShape(tipe)}
                    className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      active
                        ? "bg-emerald-600/10 border-emerald-600/45 text-emerald-950 dark:text-emerald-50"
                        : "bg-white/50 dark:bg-emerald-950/30 border-emerald-900/10 dark:border-white/10 text-emerald-900/55 dark:text-emerald-200/55"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        {getTipeSoalLabel(tipe)}
                      </div>
                      <div className="text-[11px] font-mono-tabular opacity-75">
                        {stockCount} tersedia
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                        active
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "border-emerald-900/20 dark:border-white/20"
                      }`}
                    >
                      {active && <Check size={12} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Jumlah Soal Controls */}
          <div className="space-y-3 rounded-2xl bg-white/60 dark:bg-emerald-950/35 border border-emerald-900/10 dark:border-white/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                Pengaturan Jumlah Soal Tampil
              </span>
              <div className="inline-flex p-1 rounded-xl bg-emerald-950/6 dark:bg-emerald-900/40 gap-1">
                <button
                  type="button"
                  onClick={() => setUsePerTypeQuota(false)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    !usePerTypeQuota
                      ? "bg-emerald-600 text-white"
                      : "text-emerald-900/75 dark:text-emerald-100/75"
                  }`}
                >
                  Total Proporsional
                </button>
                <button
                  type="button"
                  onClick={() => setUsePerTypeQuota(true)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    usePerTypeQuota
                      ? "bg-emerald-600 text-white"
                      : "text-emerald-900/75 dark:text-emerald-100/75"
                  }`}
                >
                  Kuota Per Bentuk
                </button>
              </div>
            </div>

            {!usePerTypeQuota ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                <div className="sm:col-span-4">
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={draftTotalCount}
                    onChange={(e) => setDraftTotalCount(e.target.value)}
                    placeholder={
                      bankMode === "remidial"
                        ? `Default ${REMEDIAL_QUESTION_COUNT} soal`
                        : "Kosong = Semua soal"
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm font-mono-tabular font-bold text-emerald-950 dark:text-emerald-50"
                  />
                </div>
                <p className="sm:col-span-8 text-xs text-emerald-800/75 dark:text-emerald-200/75 leading-relaxed">
                  {Number(draftTotalCount || 0) > 0
                    ? `Sistem akan memilih ${draftTotalCount} soal secara seimbang dari bentuk soal aktif (${availableInDraftShapes} soal tersedia).`
                    : bankMode === "remidial"
                    ? `Kosongkan atau isi 0 untuk memakai standar Remidial (${REMEDIAL_QUESTION_COUNT} soal).`
                    : `Kosongkan atau isi 0 untuk menampilkan seluruh ${availableInDraftShapes} soal yang sesuai bentuk terpilih.`}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {draftShapes.map((tipe) => {
                    const avail = bankStockStats.counts[tipe] || 0;
                    const quotaVal = draftQuotas[tipe] ?? "";
                    const over = Number(quotaVal || 0) > avail;
                    return (
                      <div key={tipe} className="space-y-1">
                        <label className="block text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 truncate">
                          {getTipeSoalLabel(tipe)}{" "}
                          <span className="font-mono-tabular opacity-65">({avail})</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={quotaVal}
                          onChange={(e) =>
                            setDraftQuotas((prev) => ({
                              ...prev,
                              [tipe]: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          placeholder="0"
                          className={`w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#f4f9f6] dark:bg-[#0d221c] border text-sm font-mono-tabular font-bold text-emerald-950 dark:text-emerald-50 ${
                            over
                              ? "border-amber-500/70"
                              : "border-emerald-900/12 dark:border-white/12"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="text-xs font-mono-tabular text-emerald-800/80 dark:text-emerald-200/80">
                  Total paket terhitung:{" "}
                  <strong className="text-emerald-950 dark:text-emerald-50">
                    {effectiveQuotaTotal} soal
                  </strong>
                </div>
              </div>
            )}

            {effectiveQuotaTotal > availableInDraftShapes && (
              <div className="text-xs text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  Permintaan {effectiveQuotaTotal} soal melebihi stok bentuk aktif ({availableInDraftShapes} soal); sistem akan menampilkan maksimal stok yang tersedia.
                </span>
              </div>
            )}
          </div>

          {ruleFeedback && (
            <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/30 px-3.5 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-100">
              {ruleFeedback}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
              {configuredRuleSummaries.length > 0
                ? `${configuredRuleSummaries.length} aturan paket soal aktif tersimpan.`
                : "Semua paket soal saat ini menggunakan pengaturan default."}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {savedRuleForSelection && (
                <button
                  type="button"
                  onClick={handleResetPackageRule}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Reset Default</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSavePackageRule}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Check size={14} />
                <span>Simpan Aturan Paket</span>
              </button>
            </div>
          </div>

          {configuredRuleSummaries.length > 0 && (
            <div className="pt-3 border-t border-emerald-500/15 space-y-2">
              <div className="text-[11px] font-semibold text-emerald-800/75 dark:text-emerald-200/75">
                Daftar Aturan Paket Aktif (Klik untuk ubah):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {configuredRuleSummaries.map((item) => {
                  const shapesText =
                    item.rule.bentukSoal && item.rule.bentukSoal.length > 0
                      ? item.rule.bentukSoal.map((t) => getTipeSoalLabel(t)).join(", ")
                      : "Semua Bentuk";
                  const countText = item.rule.jumlahSoal
                    ? `${item.rule.jumlahSoal} soal`
                    : "Semua soal";
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setBankMode(item.mode);
                        setConfigSubjectId(item.subject.id);
                      }}
                      className="text-left px-3 py-1.5 rounded-xl bg-white/75 dark:bg-emerald-950/50 border border-emerald-600/20 hover:border-emerald-600/45 text-[11px] text-emerald-950 dark:text-emerald-50 cursor-pointer"
                    >
                      <span className="font-bold">{MODE_LABELS[item.mode]}</span> ·{" "}
                      <span>{item.subject.nama}</span> ({getSubjectClass(item.subject)}) ·{" "}
                      <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-300">
                        {countText}
                      </span>{" "}
                      · <span className="opacity-75">{shapesText}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {bankMode === "remidial" && remedialCountMismatchSubjects.length > 0 && (
        <div className="rounded-3xl liquid-glass border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/25 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2">
          <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Stok soal remidial belum memenuhi target: </span>
            <span>
              {remedialCountMismatchSubjects
                .map(
                  (m) =>
                    `${m.subject.nama} (${getSubjectClass(m.subject)}: ${m.count}/${m.targetCount} soal)`
                )
                .join(", ")}
            </span>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="liquid-glass rounded-3xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4 relative">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-700/60 dark:text-emerald-300/60"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari pertanyaan, kode TP, atau deskripsi TP..."
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Mata Pelajaran ({activeSourceList.length})</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.nama}>
                {s.nama} ({normalizeKelas(s.kelas)})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Kelas</option>
            {STANDARD_CLASSES.map((kls) => (
              <option key={kls} value={kls}>
                {kls}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="ALL">Semua Bentuk Soal</option>
            <option value={TipeSoal.PG}>Pilihan Ganda</option>
            <option value={TipeSoal.PG_KOMPLEKS}>PG Kompleks</option>
            <option value={TipeSoal.ISIAN_SINGKAT}>Isian Singkat</option>
            <option value={TipeSoal.URAIAN}>Uraian (AI)</option>
          </select>
        </div>
      </div>

      {/* Question List */}
      {filteredQuestions.length === 0 ? (
        <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
            Tidak ada soal yang sesuai dengan filter.
          </p>
          <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
            Tambahkan soal baru atau ubah kata kunci pencarian Anda.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuestions.map((q, index) => (
            <article
              key={q.id}
              className="liquid-glass rounded-3xl p-5 flex flex-col md:flex-row md:items-start justify-between gap-4"
            >
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="font-mono-tabular font-bold">#{index + 1}</span>
                  <span>·</span>
                  <span className="font-semibold">{getQuestionClass(q, subjects)}</span>
                  <span>·</span>
                  <span>{q.mataPelajaran}</span>
                  <span>·</span>
                  <span className="font-semibold">{getTipeSoalLabel(q.tipeSoal)}</span>
                  <span>·</span>
                  <span className="font-mono-tabular">{q.kodeTP}</span>
                  <span>·</span>
                  <span className="font-mono-tabular">Bobot {q.bobotSkor}</span>
                  {q.gambarUrl && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300 font-semibold">
                        <ImageIcon size={12} />
                        Bergambar
                      </span>
                    </>
                  )}
                </div>

                <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                  {q.pertanyaan}
                </p>

                {q.gambarUrl && (
                  <div className="pt-0.5">
                    <img
                      src={q.gambarUrl}
                      alt={q.gambarAlt || `Gambar soal ${q.kodeTP}`}
                      className="max-h-48 max-w-full rounded-2xl border border-emerald-900/10 dark:border-white/12 bg-white/85 dark:bg-emerald-950/50 object-contain p-1.5"
                    />
                  </div>
                )}

                {q.opsiJawaban && q.opsiJawaban.length > 0 && (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                    {q.opsiJawaban.map((opsi, optIdx) => {
                      const isCorrectOpt =
                        q.tipeSoal === TipeSoal.PG
                          ? q.kunciJawaban === opsi
                          : Array.isArray(q.kunciJawaban) && q.kunciJawaban.includes(opsi);
                      return (
                        <li
                          key={optIdx}
                          className={`text-xs rounded-lg px-2.5 py-1.5 border flex items-start gap-2 ${
                            isCorrectOpt
                              ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-950 dark:text-emerald-50 font-medium"
                              : "bg-white/50 dark:bg-emerald-950/35 border-emerald-600/12 text-emerald-900/85 dark:text-emerald-100/85"
                          }`}
                        >
                          <span className="font-mono-tabular font-bold shrink-0 text-emerald-700 dark:text-emerald-300">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span className="whitespace-pre-wrap break-words leading-relaxed">
                            {opsi}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 whitespace-pre-line">
                  TP: {q.deskripsiTP}
                </p>

                <div className="text-xs text-emerald-800 dark:text-emerald-200 pt-1 leading-relaxed">
                  <span className="font-semibold">
                    {q.tipeSoal === TipeSoal.URAIAN ? "Rubrik: " : "Kunci: "}
                  </span>
                  <span className="whitespace-pre-wrap break-words">
                    {q.tipeSoal === TipeSoal.URAIAN
                      ? q.rubrik
                      : Array.isArray(q.kunciJawaban)
                      ? q.kunciJawaban.join(" | ")
                      : q.kunciJawaban}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditModal(q)}
                  className="min-w-[40px] min-h-[40px] p-2.5 rounded-2xl liquid-glass text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/15 cursor-pointer flex items-center justify-center"
                  title="Edit Soal"
                  aria-label="Edit Soal"
                >
                  <Edit3 size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteQuestion(q.id, bankMode)}
                  className="min-w-[40px] min-h-[40px] p-2.5 rounded-2xl liquid-glass text-red-600 dark:text-red-400 hover:bg-red-500/15 cursor-pointer flex items-center justify-center"
                  title="Hapus Soal"
                  aria-label="Hapus Soal"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal Add/Edit Question */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="liquid-glass-strong rounded-3xl max-w-2xl w-full p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-emerald-500/15">
              <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                {editingQuestion.id ? "Edit Butir Soal" : "Tambah Soal Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Mata Pelajaran
                  </label>
                  <select
                    value={editingQuestion.mataPelajaran}
                    onChange={(e) => {
                      const matched = subjects.find((s) => s.nama === e.target.value);
                      setEditingQuestion({
                        ...editingQuestion,
                        mataPelajaran: e.target.value,
                        kelas: editingQuestion.id
                          ? editingQuestion.kelas
                          : normalizeKelas(matched?.kelas),
                      });
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.nama}>
                        {s.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Target Kelas
                  </label>
                  <select
                    value={normalizeKelas(editingQuestion.kelas)}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, kelas: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50"
                  >
                    {STANDARD_CLASSES.map((kls) => (
                      <option key={kls} value={kls}>
                        {kls}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Bentuk Soal
                  </label>
                  <select
                    value={editingQuestion.tipeSoal}
                    onChange={(e) => handleTypeChange(e.target.value as TipeSoal)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50"
                  >
                    <option value={TipeSoal.PG}>Pilihan Ganda (PG)</option>
                    <option value={TipeSoal.PG_KOMPLEKS}>PG Kompleks (Checkbox)</option>
                    <option value={TipeSoal.ISIAN_SINGKAT}>Isian Singkat</option>
                    <option value={TipeSoal.URAIAN}>Uraian (AI Auto-Grading)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Bobot Skor
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editingQuestion.bobotSkor}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        bobotSkor: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm font-mono-tabular text-emerald-950 dark:text-emerald-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Kode TP
                  </label>
                  <input
                    type="text"
                    value={editingQuestion.kodeTP}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, kodeTP: e.target.value })
                    }
                    placeholder="Contoh: TP.MTK.01"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm font-mono-tabular text-emerald-950 dark:text-emerald-50"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Deskripsi Tujuan Pembelajaran (TP)
                  </label>
                  <input
                    type="text"
                    value={editingQuestion.deskripsiTP}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, deskripsiTP: e.target.value })
                    }
                    placeholder="Kompetensi yang diukur oleh soal ini..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                    Pertanyaan &amp; Teks Bacaan / Stimulus
                  </label>
                  <span className="text-[11px] text-emerald-800/65 dark:text-emerald-200/65">
                    Tekan Enter untuk baris baru / paragraf
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={editingQuestion.pertanyaan}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, pertanyaan: e.target.value })
                  }
                  placeholder="Tuliskan teks bacaan, stimulus, atau pertanyaan soal di sini..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm leading-relaxed whitespace-pre-wrap text-emerald-950 dark:text-emerald-50"
                />
              </div>

              {/* Gambar Pendukung Soal (Opsional) */}
              <div className="rounded-2xl bg-white/60 dark:bg-emerald-950/40 border border-emerald-900/10 dark:border-white/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                    <ImageIcon size={15} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Gambar Soal (Opsional)</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={imageFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleQuestionImageUpload(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={imageUploadBusy}
                      onClick={() => imageFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600/12 hover:bg-emerald-600/22 text-emerald-800 dark:text-emerald-200 text-xs font-semibold cursor-pointer disabled:opacity-55"
                    >
                      <Upload size={13} />
                      <span>{imageUploadBusy ? "Memproses..." : "Unggah Gambar"}</span>
                    </button>
                    {editingQuestion.gambarUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingQuestion({
                            ...editingQuestion,
                            gambarUrl: "",
                            gambarAlt: "",
                          })
                        }
                        className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 size={13} />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={editingQuestion.gambarUrl || ""}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, gambarUrl: e.target.value })
                    }
                    placeholder="Atau tempel URL gambar (https://...)"
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50"
                  />
                  <input
                    type="text"
                    value={editingQuestion.gambarAlt || ""}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, gambarAlt: e.target.value })
                    }
                    placeholder="Keterangan gambar (opsional)"
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50"
                  />
                </div>

                {imageError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{imageError}</p>
                )}

                {editingQuestion.gambarUrl && editingQuestion.gambarUrl.trim() && (
                  <div className="rounded-xl border border-emerald-900/10 dark:border-white/10 bg-white/85 dark:bg-emerald-950/60 p-2 flex justify-center">
                    <img
                      src={editingQuestion.gambarUrl}
                      alt={editingQuestion.gambarAlt || "Pratinjau gambar soal"}
                      className="max-h-48 max-w-full rounded-lg object-contain"
                    />
                  </div>
                )}
              </div>

              {(editingQuestion.tipeSoal === TipeSoal.PG ||
                editingQuestion.tipeSoal === TipeSoal.PG_KOMPLEKS) && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                      Opsi Jawaban &amp; Kunci ({editingQuestion.tipeSoal === TipeSoal.PG ? "Pilih 1" : "Centang >= 1"})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingQuestion({
                          ...editingQuestion,
                          opsiJawaban: [
                            ...editingQuestion.opsiJawaban,
                            `Opsi ${editingQuestion.opsiJawaban.length + 1}`,
                          ],
                        })
                      }
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      + Tambah Opsi
                    </button>
                  </div>

                  {editingQuestion.opsiJawaban.map((opsi, idx) => {
                    const isKey =
                      editingQuestion.tipeSoal === TipeSoal.PG
                        ? editingQuestion.kunciJawaban === opsi
                        : Array.isArray(editingQuestion.kunciJawaban) &&
                          editingQuestion.kunciJawaban.includes(opsi);

                    return (
                      <div key={idx} className="flex items-start gap-2">
                        <input
                          type={editingQuestion.tipeSoal === TipeSoal.PG ? "radio" : "checkbox"}
                          name="kunci-opsi"
                          checked={isKey}
                          onChange={() => {
                            if (editingQuestion.tipeSoal === TipeSoal.PG) {
                              setEditingQuestion({ ...editingQuestion, kunciJawaban: opsi });
                            } else {
                              const current = Array.isArray(editingQuestion.kunciJawaban)
                                ? editingQuestion.kunciJawaban
                                : [];
                              const next = current.includes(opsi)
                                ? current.filter((x) => x !== opsi)
                                : [...current, opsi];
                              setEditingQuestion({ ...editingQuestion, kunciJawaban: next });
                            }
                          }}
                          className="accent-emerald-600 w-4 h-4 shrink-0 mt-2.5 cursor-pointer"
                          title="Tandai sebagai kunci jawaban"
                        />
                        <textarea
                          rows={2}
                          value={opsi}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            const nextOpts = [...editingQuestion.opsiJawaban];
                            const oldVal = nextOpts[idx];
                            nextOpts[idx] = nextVal;

                            let nextKey = editingQuestion.kunciJawaban;
                            if (
                              editingQuestion.tipeSoal === TipeSoal.PG &&
                              nextKey === oldVal
                            ) {
                              nextKey = nextVal;
                            } else if (
                              editingQuestion.tipeSoal === TipeSoal.PG_KOMPLEKS &&
                              Array.isArray(nextKey)
                            ) {
                              nextKey = nextKey.map((k) => (k === oldVal ? nextVal : k));
                            }

                            setEditingQuestion({
                              ...editingQuestion,
                              opsiJawaban: nextOpts,
                              kunciJawaban: nextKey,
                            });
                          }}
                          placeholder={`Opsi ${String.fromCharCode(65 + idx)} (mendukung baris baru / Enter)`}
                          className="flex-1 px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm leading-relaxed whitespace-pre-wrap text-emerald-950 dark:text-emerald-50"
                        />
                        {editingQuestion.opsiJawaban.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextOpts = editingQuestion.opsiJawaban.filter(
                                (_, i) => i !== idx
                              );
                              setEditingQuestion({
                                ...editingQuestion,
                                opsiJawaban: nextOpts,
                              });
                            }}
                            className="p-2 mt-1 text-red-600 hover:bg-red-500/10 rounded-xl cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {editingQuestion.tipeSoal === TipeSoal.ISIAN_SINGKAT && (
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Kunci Jawaban (pisahkan alternatif dengan tanda | )
                  </label>
                  <input
                    type="text"
                    value={String(editingQuestion.kunciJawaban || "")}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, kunciJawaban: e.target.value })
                    }
                    placeholder="Contoh: oksigen|o2"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm text-emerald-950 dark:text-emerald-50"
                  />
                </div>
              )}

              {editingQuestion.tipeSoal === TipeSoal.URAIAN && (
                <div>
                  <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                    Contoh Jawaban Referensi (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={String(editingQuestion.kunciJawaban || "")}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, kunciJawaban: e.target.value })
                    }
                    placeholder="Jawaban ideal sebagai acuan..."
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm leading-relaxed whitespace-pre-wrap text-emerald-950 dark:text-emerald-50"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                  Pedoman Penskoran / Rubrik{" "}
                  {editingQuestion.tipeSoal === TipeSoal.URAIAN ? "(Wajib untuk AI Auto-Grading)" : "(Catatan Pembahasan)"}
                </label>
                <textarea
                  rows={3}
                  value={editingQuestion.rubrik}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, rubrik: e.target.value })
                  }
                  placeholder="Jelaskan rincian poin atau kriteria penilaian esai..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-sm leading-relaxed whitespace-pre-wrap text-emerald-950 dark:text-emerald-50"
                />
              </div>

              {formError && (
                <div className="rounded-2xl bg-red-500/10 border border-red-500/25 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingQuestion(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Simpan Soal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
