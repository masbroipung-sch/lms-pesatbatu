import React, { useMemo, useState } from "react";
import { AlertTriangle, Edit3, Plus, Search, Trash2, X } from "lucide-react";
import { Question, SubjectConfig, TipeSoal } from "../../types/cbt";
import { getTipeSoalLabel } from "../../utils/grading";
import {
  getQuestionClass,
  getSubjectClass,
  isSameClass,
  normalizeKelas,
  STANDARD_CLASSES,
} from "../../utils/classAccess";
import { REMEDIAL_QUESTION_COUNT } from "../../utils/remedial";

export type QuestionBankTarget = "ujian" | "latihan" | "remidial";

interface QuestionBankTabProps {
  subjects: SubjectConfig[];
  questions: Question[];
  practiceQuestions: Question[];
  remedialQuestions: Question[];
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
  opsiJawaban: ["Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D"],
  kunciJawaban: "Pilihan A",
  rubrik: "",
  bobotSkor: 1,
});

export function QuestionBankTab({
  subjects,
  questions,
  practiceQuestions,
  remedialQuestions,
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

  const activeSourceList =
    bankMode === "ujian"
      ? questions
      : bankMode === "latihan"
      ? practiceQuestions
      : remedialQuestions;

  const remedialCountMismatchSubjects = useMemo(() => {
    if (bankMode !== "remidial") return [];
    return subjects
      .map((s) => {
        const sClass = getSubjectClass(s);
        const count = remedialQuestions.filter(
          (q) =>
            q.mataPelajaran === s.nama &&
            isSameClass(getQuestionClass(q, subjects), sClass)
        ).length;
        return { subject: s, count };
      })
      .filter((item) => item.count !== REMEDIAL_QUESTION_COUNT);
  }, [bankMode, subjects, remedialQuestions]);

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
  };

  const openEditModal = (q: Question) => {
    const cloned = structuredClone(q);
    cloned.kelas = getQuestionClass(cloned, subjects);
    setEditingQuestion(cloned);
    setFormError("");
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

    const finalQuestion: Question = {
      ...editingQuestion,
      kelas: normalizeKelas(editingQuestion.kelas),
      id:
        editingQuestion.id ||
        `${bankMode === "remidial" ? "rem" : "q"}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
      pertanyaan: normalizedPertanyaan,
      opsiJawaban: normalizedOptions,
      kunciJawaban: normalizedKey,
      rubrik: normalizedRubrik,
    };

    onSaveQuestion(finalQuestion, bankMode);
    setEditingQuestion(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
            Bank Soal & Tujuan Pembelajaran (TP)
          </h2>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Kelola soal Ujian Resmi, Tugas (total nilai otomatis 100), dan Paket Remidial ({REMEDIAL_QUESTION_COUNT} soal per mata pelajaran).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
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

      {bankMode === "remidial" && (
        <div className="rounded-3xl liquid-glass border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/25 px-4 py-3.5 text-xs text-amber-950 dark:text-amber-100 space-y-1.5">
          <div className="font-bold flex items-center gap-2">
            <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Paket Remidial Standar: {REMEDIAL_QUESTION_COUNT} Soal per Mata Pelajaran
            </span>
          </div>
          <p className="text-amber-900/80 dark:text-amber-200/80 leading-relaxed">
            Saat siswa mengerjakan Menu Remidial pada suatu mata pelajaran, sistem mengambil maksimal {REMEDIAL_QUESTION_COUNT} soal pertama dari daftar ini. Semua jawaban soal remidial dapat dikoreksi oleh guru di menu Nilai &amp; Koreksi.
          </p>
          {remedialCountMismatchSubjects.length > 0 && (
            <div className="pt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              Catatan jumlah soal berbeda dari {REMEDIAL_QUESTION_COUNT}:{" "}
              {remedialCountMismatchSubjects
                .map((m) => `${m.subject.nama} (${getSubjectClass(m.subject)}: ${m.count} soal)`)
                .join(", ")}
            </div>
          )}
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
            <option value="ALL">Semua Tipe Soal</option>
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
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <span className="font-mono-tabular font-bold">#{index + 1}</span>
                  <span>·</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 font-semibold">
                    {getQuestionClass(q, subjects)}
                  </span>
                  <span>·</span>
                  <span>{q.mataPelajaran}</span>
                  <span>·</span>
                  <span className="font-semibold">{getTipeSoalLabel(q.tipeSoal)}</span>
                  <span>·</span>
                  <span className="font-mono-tabular">{q.kodeTP}</span>
                  <span>·</span>
                  <span className="font-mono-tabular">Bobot {q.bobotSkor}</span>
                </div>

                <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                  {q.pertanyaan}
                </p>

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
                    Tipe Soal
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

              {(editingQuestion.tipeSoal === TipeSoal.PG ||
                editingQuestion.tipeSoal === TipeSoal.PG_KOMPLEKS) && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                      Opsi Jawaban & Kunci ({editingQuestion.tipeSoal === TipeSoal.PG ? "Pilih 1" : "Centang >= 1"})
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
