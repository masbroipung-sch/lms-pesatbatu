import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
  ListOrdered,
  RotateCcw,
  Search,
  Trophy,
  X,
} from "lucide-react";
import {
  AttitudeAspectKey,
  AttitudeRating,
  StudentAttitudeAssessment,
  StudentRecord,
  StudentSubmission,
  SubjectConfig,
  TaskSubmission,
} from "../../types/cbt";
import { normalizeKelas, STANDARD_CLASSES } from "../../utils/classAccess";
import {
  ATTITUDE_CRITERIA_LIST,
  buildAllRaporRows,
  buildStudentLegerAndRanks,
  formatAttitudeSummaryText,
  RaporGradeEntry,
} from "../../utils/raport";

interface RaportTabProps {
  students: StudentRecord[];
  subjects: SubjectConfig[];
  submissions: StudentSubmission[];
  taskSubmissions: TaskSubmission[];
  onUpdateStudentAttitude?: (
    studentId: string,
    penilaianSikap: StudentAttitudeAssessment
  ) => void;
}

type CompletionFilter = "ada_nilai" | "lengkap" | "semua";
type RaportSubView = "per_mapel" | "leger_peringkat";

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
) {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function RaportTab({
  students,
  subjects,
  submissions,
  taskSubmissions,
  onUpdateStudentAttitude,
}: RaportTabProps) {
  const [subView, setSubView] = useState<RaportSubView>("per_mapel");
  const [filterClass, setFilterClass] = useState<string>("ALL");
  const [filterSubject, setFilterSubject] = useState<string>("ALL");
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>("ada_nilai");
  const [searchTerm, setSearchTerm] = useState("");
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<RaporGradeEntry | null>(null);
  const [selectedLegerStudentId, setSelectedLegerStudentId] = useState<string | null>(
    null
  );

  // Editable global e-Rapor note per studentId (di Keterangan Nilai Leger)
  const [customLegerNotes, setCustomLegerNotes] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Download Modal State
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadClassScope, setDownloadClassScope] = useState<string>("ALL");
  const [downloadSubjectChoice, setDownloadSubjectChoice] = useState<string>("");
  const [downloadFeedback, setDownloadFeedback] = useState<string>("");

  const includeIncomplete = completionFilter === "semua";

  const allRows = useMemo(
    () =>
      buildAllRaporRows(
        students,
        subjects,
        submissions,
        taskSubmissions,
        includeIncomplete
      ),
    [students, subjects, submissions, taskSubmissions, includeIncomplete]
  );

  const subjectNames = useMemo(() => {
    const names = new Set<string>();
    subjects.filter((s) => s.aktif).forEach((s) => names.add(s.nama));
    return Array.from(names).sort((a, b) => a.localeCompare(b, "id"));
  }, [subjects]);

  const effectiveDownloadSubject =
    downloadSubjectChoice || (filterSubject !== "ALL" ? filterSubject : subjectNames[0] || "");

  const legerData = useMemo(
    () =>
      buildStudentLegerAndRanks(
        students,
        subjects,
        submissions,
        taskSubmissions,
        filterClass
      ),
    [students, subjects, submissions, taskSubmissions, filterClass]
  );

  const selectedLegerStudent = useMemo(
    () =>
      legerData.rows.find((r) => r.studentId === selectedLegerStudentId) || null,
    [legerData.rows, selectedLegerStudentId]
  );

  const handleToggleAttitudeAspect = (
    studentId: string,
    currentSikap: StudentAttitudeAssessment,
    aspectKey: AttitudeAspectKey,
    rating: AttitudeRating
  ) => {
    if (!onUpdateStudentAttitude) return;
    const next: StudentAttitudeAssessment = { ...currentSikap };
    if (next[aspectKey] === rating) {
      delete next[aspectKey];
    } else {
      next[aspectKey] = rating;
    }
    onUpdateStudentAttitude(studentId, next);
  };

  const handleSetAllAttitudeBaik = (studentId: string) => {
    if (!onUpdateStudentAttitude) return;
    const next: StudentAttitudeAssessment = {};
    for (const item of ATTITUDE_CRITERIA_LIST) {
      next[item.key] = "baik";
    }
    onUpdateStudentAttitude(studentId, next);
  };

  const handleResetAttitude = (studentId: string) => {
    if (!onUpdateStudentAttitude) return;
    onUpdateStudentAttitude(studentId, {});
  };

  const filteredLegerRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return legerData.rows.filter((row) => {
      if (completionFilter === "ada_nilai" && row.jumlahMapelDinilai === 0) {
        return false;
      }
      if (
        completionFilter === "lengkap" &&
        (row.jumlahMapelDinilai === 0 ||
          Object.values(row.subjectValues).some(
            (v) => v.kelengkapan !== "lengkap"
          ))
      ) {
        return false;
      }
      if (q) {
        const matchName = row.namaSiswa.toLowerCase().includes(q);
        const matchAbsen = String(row.noAbsen).includes(q);
        if (!matchName && !matchAbsen) return false;
      }
      return true;
    });
  }, [legerData.rows, completionFilter, searchTerm]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allRows.filter((row) => {
      if (filterClass !== "ALL" && normalizeKelas(row.kelas) !== filterClass) {
        return false;
      }
      if (filterSubject !== "ALL" && row.mataPelajaran !== filterSubject) {
        return false;
      }
      if (completionFilter === "lengkap" && row.kelengkapan !== "lengkap") {
        return false;
      }
      if (q) {
        const matchName = row.namaSiswa.toLowerCase().includes(q);
        const matchAbsen = String(row.noAbsen).includes(q);
        const matchSubject = row.mataPelajaran.toLowerCase().includes(q);
        if (!matchName && !matchAbsen && !matchSubject) return false;
      }
      return true;
    });
  }, [allRows, filterClass, filterSubject, completionFilter, searchTerm]);

  const stats = useMemo(() => {
    const scored = filteredRows.filter((r) => r.nilaiFinalRapor !== null);
    const avg =
      scored.length > 0
        ? Math.round(
            (scored.reduce((acc, r) => acc + (r.nilaiFinalRapor || 0), 0) /
              scored.length) *
              10
          ) / 10
        : 0;
    const lengkapCount = filteredRows.filter((r) => r.kelengkapan === "lengkap").length;
    const needGuidanceCount = filteredRows.filter(
      (r) => r.tpBelumTercapai.length > 0
    ).length;

    return {
      totalEntries: filteredRows.length,
      avgRapor: avg,
      lengkapCount,
      needGuidanceCount,
    };
  }, [filteredRows]);

  const hasActiveFilter =
    searchTerm.trim() !== "" ||
    filterClass !== "ALL" ||
    filterSubject !== "ALL" ||
    completionFilter !== "ada_nilai";

  const resetFilters = () => {
    setSearchTerm("");
    setFilterClass("ALL");
    setFilterSubject("ALL");
    setCompletionFilter("ada_nilai");
  };

  const getActiveLegerNote = (entry: (typeof legerData.rows)[number]): string =>
    customLegerNotes[entry.studentId] ?? entry.catatanUmumERapor;

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2400);
  };

  const handleCopySubject = async (
    kind: "deskripsi" | "lengkap",
    entry: RaporGradeEntry
  ) => {
    let textToCopy = "";
    if (kind === "deskripsi") {
      textToCopy = entry.deskripsiCapaian;
    } else {
      const tpOk =
        entry.tpTercapai.map((t) => `${t.kodeTP} (${t.persentase}%)`).join(", ") || "-";
      const tpNeed =
        entry.tpBelumTercapai.map((t) => `${t.kodeTP} (${t.persentase}%)`).join(", ") ||
        "-";
      textToCopy = [
        `Nama: ${entry.namaSiswa} (${entry.kelas}, Absen ${entry.noAbsen})`,
        `Mata Pelajaran: ${entry.mataPelajaran}`,
        `Nilai Rapor: ${entry.nilaiFinalRapor ?? "-"} (KKM: ${entry.kktp})`,
        `TP Tercapai: ${tpOk}`,
        `TP Perlu Bimbingan: ${tpNeed}`,
        `Deskripsi Capaian: ${entry.deskripsiCapaian}`,
      ].join("\n");
    }

    const ok = await copyTextSafe(textToCopy);
    if (ok) {
      markCopied(`subj-${kind}`);
    }
  };

  const handleCopyLegerNote = async (
    entry: (typeof legerData.rows)[number],
    includeScoreSummary = false,
    feedbackKey?: string
  ) => {
    const note = getActiveLegerNote(entry);
    const textToCopy = includeScoreSummary
      ? [
          `Nama: ${entry.namaSiswa} (${entry.kelas}, Absen ${entry.noAbsen})`,
          `Peringkat Kelas: ${entry.peringkat ? `#${entry.peringkat}` : "-"}`,
          `Rata-Rata Rapor: ${entry.rataRataRapor || "-"} (${entry.predikat})`,
          `Total Nilai: ${entry.totalNilaiRapor || "-"} (${entry.jumlahMapelDinilai}/${entry.jumlahMapelAktif} Mapel)`,
          `TP Tercapai: ${entry.totalTpTercapai} · TP Perlu Bimbingan: ${entry.totalTpBelumTercapai}`,
          `Catatan Rapor: ${note}`,
        ].join("\n")
      : note;

    const ok = await copyTextSafe(textToCopy);
    if (ok) {
      markCopied(feedbackKey || (includeScoreSummary ? "leger-full" : "leger-note"));
    }
  };

  // Multi-option Rekap Nilai Download Handlers
  const dateStamp = new Date().toISOString().slice(0, 10);
  const scopeSlug =
    downloadClassScope === "ALL"
      ? "semua-kelas"
      : downloadClassScope.toLowerCase().replace(/\s+/g, "-");

  const handleDownloadLegerAllSubjectsWithRank = () => {
    const leger = buildStudentLegerAndRanks(
      students,
      subjects,
      submissions,
      taskSubmissions,
      downloadClassScope
    );
    const headers = [
      "Peringkat Kelas",
      "Kelas",
      "No Absen",
      "Nama Siswa",
      ...leger.subjectColumns,
      "Mapel Dinilai",
      "Total Nilai Rapor",
      "Rata-Rata Rapor",
      "Predikat",
      "Jumlah TP Tercapai",
      "Jumlah TP Perlu Bimbingan",
      "Penilaian Sikap (7 Aspek)",
      "Keterangan / Catatan Rapor (Global)",
    ];
    const rows = leger.rows.map((r) => [
      r.peringkat ?? "-",
      r.kelas,
      r.noAbsen,
      r.namaSiswa,
      ...leger.subjectColumns.map((col) => r.subjectValues[col]?.nilaiFinalRapor ?? "-"),
      `${r.jumlahMapelDinilai}/${r.jumlahMapelAktif}`,
      r.totalNilaiRapor || "-",
      r.rataRataRapor || "-",
      r.predikat,
      r.totalTpTercapai,
      r.totalTpBelumTercapai,
      formatAttitudeSummaryText(r.penilaianSikap),
      getActiveLegerNote(r),
    ]);
    const filename = `rekap-leger-peringkat-${scopeSlug}-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    setDownloadFeedback(`Berhasil mengunduh ${filename}`);
  };

  const handleDownloadRankingSummary = () => {
    const leger = buildStudentLegerAndRanks(
      students,
      subjects,
      submissions,
      taskSubmissions,
      downloadClassScope
    );
    const headers = [
      "Peringkat",
      "Kelas",
      "No Absen",
      "Nama Siswa",
      "Mapel Dinilai",
      "Total Nilai Rapor",
      "Rata-Rata Nilai Rapor",
      "Predikat",
      "TP Tercapai",
      "TP Perlu Bimbingan",
      "Penilaian Sikap (7 Aspek)",
      "Keterangan / Catatan Rapor (Global)",
    ];
    const rows = leger.rows.map((r) => [
      r.peringkat ?? "-",
      r.kelas,
      r.noAbsen,
      r.namaSiswa,
      `${r.jumlahMapelDinilai}/${r.jumlahMapelAktif}`,
      r.totalNilaiRapor || "-",
      r.rataRataRapor || "-",
      r.predikat,
      r.totalTpTercapai,
      r.totalTpBelumTercapai,
      formatAttitudeSummaryText(r.penilaianSikap),
      getActiveLegerNote(r),
    ]);
    const filename = `rekap-peringkat-siswa-${scopeSlug}-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    setDownloadFeedback(`Berhasil mengunduh ${filename}`);
  };

  const handleDownloadFullDetailAllSubjects = () => {
    const leger = buildStudentLegerAndRanks(
      students,
      subjects,
      submissions,
      taskSubmissions,
      downloadClassScope
    );
    const rankByStudentId = new Map<string, number | null>(
      leger.rows.map((r) => [r.studentId, r.peringkat])
    );

    const allDetailRows = buildAllRaporRows(
      students,
      subjects,
      submissions,
      taskSubmissions,
      true
    ).filter(
      (r) => downloadClassScope === "ALL" || normalizeKelas(r.kelas) === downloadClassScope
    );

    const headers = [
      "Peringkat Siswa di Kelas",
      "Kelas",
      "No Absen",
      "Nama Siswa",
      "Mata Pelajaran",
      "Kode Mapel",
      "KKM",
      "Nilai Tugas (100)",
      "Nilai Asesmen",
      "Status Remidial",
      "Nilai Final Rapor",
      "TP Tercapai",
      "TP Perlu Bimbingan",
      "Deskripsi Capaian e-Rapor",
    ];

    const rows = allDetailRows.map((row) => [
      rankByStudentId.get(row.studentId) ?? "-",
      row.kelas,
      row.noAbsen,
      row.namaSiswa,
      row.mataPelajaran,
      row.kodeMapel,
      row.kktp,
      row.nilaiTugas ?? "-",
      row.nilaiAsesmen ?? "-",
      row.statusRemidial === "sudah_remidial"
        ? "Sudah Remidial"
        : row.statusRemidial === "perlu_remidial"
        ? "Perlu Remidial"
        : row.statusRemidial === "tuntas"
        ? "Tuntas"
        : "-",
      row.nilaiFinalRapor ?? "-",
      row.tpTercapai.map((tp) => `${tp.kodeTP} (${tp.persentase}%)`).join("; ") || "-",
      row.tpBelumTercapai.map((tp) => `${tp.kodeTP} (${tp.persentase}%)`).join("; ") || "-",
      row.deskripsiCapaian,
    ]);

    const filename = `rekap-lengkap-semua-mapel-${scopeSlug}-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    setDownloadFeedback(`Berhasil mengunduh ${filename}`);
  };

  const handleDownloadPerSubjectRanked = () => {
    const targetSubject = effectiveDownloadSubject;
    const rowsForSubject = buildAllRaporRows(
      students,
      subjects,
      submissions,
      taskSubmissions,
      true
    ).filter(
      (r) =>
        r.mataPelajaran === targetSubject &&
        (downloadClassScope === "ALL" || normalizeKelas(r.kelas) === downloadClassScope)
    );

    const sorted = [...rowsForSubject].sort(
      (a, b) =>
        a.kelas.localeCompare(b.kelas) ||
        (b.nilaiFinalRapor ?? -1) - (a.nilaiFinalRapor ?? -1) ||
        (b.skorGabunganMentah ?? -1) - (a.skorGabunganMentah ?? -1) ||
        a.noAbsen - b.noAbsen
    );

    const rankMap = new Map<string, number | null>();
    let lastKelas = "";
    let classIdx = 0;
    let currentRank = 0;
    let prevScore: number | null = null;

    for (const r of sorted) {
      if (r.kelas !== lastKelas) {
        lastKelas = r.kelas;
        classIdx = 0;
        currentRank = 0;
        prevScore = null;
      }
      if (r.nilaiFinalRapor === null) {
        rankMap.set(r.key, null);
        continue;
      }
      classIdx += 1;
      if (prevScore === null || r.nilaiFinalRapor !== prevScore) {
        currentRank = classIdx;
      }
      prevScore = r.nilaiFinalRapor;
      rankMap.set(r.key, currentRank);
    }

    const headers = [
      "Peringkat Mapel",
      "Kelas",
      "No Absen",
      "Nama Siswa",
      "Mata Pelajaran",
      "KKM",
      "Nilai Tugas",
      "Nilai Asesmen",
      "Nilai Final Rapor",
      "TP Tercapai",
      "TP Perlu Bimbingan",
      "Deskripsi Capaian",
    ];
    const rows = sorted.map((r) => [
      rankMap.get(r.key) ?? "-",
      r.kelas,
      r.noAbsen,
      r.namaSiswa,
      r.mataPelajaran,
      r.kktp,
      r.nilaiTugas ?? "-",
      r.nilaiAsesmen ?? "-",
      r.nilaiFinalRapor ?? "-",
      r.tpTercapai.map((tp) => `${tp.kodeTP} (${tp.persentase}%)`).join("; ") || "-",
      r.tpBelumTercapai.map((tp) => `${tp.kodeTP} (${tp.persentase}%)`).join("; ") || "-",
      r.deskripsiCapaian,
    ]);

    const subjSlug = targetSubject
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const filename = `rekap-mapel-${subjSlug || "umum"}-${scopeSlug}-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    setDownloadFeedback(`Berhasil mengunduh ${filename}`);
  };

  const handleDownloadERaporFormat = () => {
    const rowsToExport = buildAllRaporRows(
      students,
      subjects,
      submissions,
      taskSubmissions,
      false
    ).filter(
      (r) =>
        (downloadClassScope === "ALL" || normalizeKelas(r.kelas) === downloadClassScope) &&
        (filterSubject === "ALL" || r.mataPelajaran === filterSubject)
    );

    const headers = [
      "No Absen",
      "Nama Siswa",
      "Kelas",
      "Mata Pelajaran",
      "Nilai Rapor",
      "Deskripsi Kompetensi Tercapai (e-Rapor)",
      "Deskripsi Perlu Bimbingan (e-Rapor)",
    ];

    const rows = rowsToExport.map((row) => [
      row.noAbsen,
      row.namaSiswa,
      row.kelas,
      row.mataPelajaran,
      row.nilaiFinalRapor ?? "-",
      row.tpTercapai.length > 0
        ? `Menunjukkan penguasaan pada ${row.tpTercapai
            .map((t) => `${t.kodeTP} (${t.deskripsiTP})`)
            .join("; ")}.`
        : "-",
      row.tpBelumTercapai.length > 0
        ? `Perlu bimbingan pada ${row.tpBelumTercapai
            .map((t) => `${t.kodeTP} (${t.deskripsiTP})`)
            .join("; ")}.`
        : "Semua TP tuntas.",
    ]);

    const filename = `format-e-rapor-${scopeSlug}-${dateStamp}.csv`;
    downloadCsvFile(filename, headers, rows);
    setDownloadFeedback(`Berhasil mengunduh ${filename}`);
  };

  return (
    <div className="space-y-5">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
            Nilai Rapor &amp; Peringkat
          </h2>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Pengolahan nilai Tugas (40%) + Asesmen (60%), leger kelas, penilaian sikap 7 aspek, dan catatan e-Rapor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFormulaInfo((v) => !v)}
            className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-2xl border text-xs font-semibold cursor-pointer ${
              showFormulaInfo
                ? "bg-emerald-950 text-white border-emerald-950 dark:bg-emerald-500 dark:text-emerald-950"
                : "liquid-glass border-emerald-900/12 dark:border-white/15 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10"
            }`}
          >
            <Info size={14} />
            <span>Rumus</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDownloadClassScope(filterClass);
              if (filterSubject !== "ALL") {
                setDownloadSubjectChoice(filterSubject);
              } else if (!downloadSubjectChoice && subjectNames.length > 0) {
                setDownloadSubjectChoice(subjectNames[0]);
              }
              setDownloadFeedback("");
              setDownloadModalOpen(true);
            }}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Download size={15} />
            <span>Unduh Rekap</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </div>

      {/* Collapsible Formula Info */}
      {showFormulaInfo && (
        <div className="rounded-2xl liquid-glass border-emerald-500/25 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-100 leading-relaxed">
          <strong className="font-semibold">Formula Nilai Rapor:</strong> 40% Nilai Tugas + 60% Nilai Final Asesmen, dikalibrasi monotonik agar bernilai di atas KKM (&gt; KKM) dan maksimal 97. Penilaian sikap 7 aspek dan catatan wali kelas global dikelola di menu{" "}
          <strong>Leger &amp; Peringkat</strong>.
        </div>
      )}

      {/* Compact Segmented Summary Strip */}
      <div className="liquid-glass rounded-3xl grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-emerald-900/10 dark:divide-white/10">
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
            Entri Nilai Rapor
          </div>
          <div className="mt-0.5 text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
            {stats.totalEntries}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
            Rata-Rata Rapor
          </div>
          <div className="mt-0.5 text-xl font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
            {stats.avgRapor || "-"}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
            Lengkap Tugas + Asesmen
          </div>
          <div className="mt-0.5 text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50">
            {stats.lengkapCount}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium text-amber-800/80 dark:text-amber-200/80">
            Perlu Bimbingan TP
          </div>
          <div className="mt-0.5 text-xl font-bold font-mono-tabular text-amber-700 dark:text-amber-300">
            {stats.needGuidanceCount}
          </div>
        </div>
      </div>

      {/* Segmented View Switcher */}
      <div className="inline-flex flex-wrap p-1 rounded-2xl bg-emerald-950/6 dark:bg-emerald-950/50 border border-emerald-600/15 gap-1">
        <button
          type="button"
          onClick={() => setSubView("per_mapel")}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            subView === "per_mapel"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
          }`}
        >
          <FileSpreadsheet size={14} />
          <span>Rincian Per Mapel</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView("leger_peringkat")}
          className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            subView === "leger_peringkat"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
          }`}
        >
          <Trophy size={14} />
          <span>Leger, Sikap &amp; Peringkat</span>
        </button>
      </div>

      {/* Streamlined Filter Toolbar */}
      <div className="liquid-glass rounded-3xl p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-700/60 dark:text-emerald-300/60"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama siswa, no absen, atau mapel..."
            className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs sm:text-sm text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <select
          value={filterClass}
          onChange={(e) => setFilterClass(e.target.value)}
          className="min-h-[40px] px-3 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50"
        >
          <option value="ALL">Semua Kelas</option>
          {STANDARD_CLASSES.map((kls) => (
            <option key={kls} value={kls}>
              {kls}
            </option>
          ))}
        </select>

        {subView === "per_mapel" && (
          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="min-h-[40px] px-3 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50"
          >
            <option value="ALL">Semua Mapel</option>
            {subjectNames.map((nama) => (
              <option key={nama} value={nama}>
                {nama}
              </option>
            ))}
          </select>
        )}

        <select
          value={completionFilter}
          onChange={(e) => setCompletionFilter(e.target.value as CompletionFilter)}
          className="min-h-[40px] px-3 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50"
        >
          <option value="ada_nilai">Memiliki Nilai</option>
          <option value="lengkap">Lengkap (Tugas + Asesmen)</option>
          <option value="semua">Semua Siswa</option>
        </select>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-2xl border border-emerald-900/15 dark:border-white/15 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/10 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* VIEW 1: RINCIAN PER MATA PELAJARAN */}
      {subView === "per_mapel" ? (
        filteredRows.length === 0 ? (
          <div className="liquid-glass rounded-3xl p-10 text-center space-y-1.5">
            <Award size={26} className="mx-auto text-emerald-600/55" />
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
              Belum ada data Nilai Rapor yang sesuai filter.
            </p>
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
              Pilih filter &ldquo;Semua Siswa&rdquo; jika siswa belum memiliki nilai.
            </p>
          </div>
        ) : (
          <div className="rounded-3xl liquid-glass overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-emerald-900/10 dark:border-white/10 text-[11px] uppercase tracking-wider text-emerald-800/70 dark:text-emerald-200/70 bg-emerald-500/4">
                    <th className="py-3 px-4 font-semibold">Siswa</th>
                    <th className="py-3 px-3 font-semibold">Mata Pelajaran</th>
                    <th className="py-3 px-3 font-semibold text-right">Tugas</th>
                    <th className="py-3 px-3 font-semibold text-right">Asesmen</th>
                    <th className="py-3 px-3 font-semibold text-right">Final Rapor</th>
                    <th className="py-3 px-3 font-semibold">Capaian TP</th>
                    <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-900/8 dark:divide-white/8">
                  {filteredRows.map((row) => {
                    const totalTp = row.tpTercapai.length + row.tpBelumTercapai.length;
                    return (
                      <tr key={row.key} className="hover:bg-emerald-500/4">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                            {row.namaSiswa}
                          </div>
                          <div className="text-xs font-mono-tabular text-emerald-800/70 dark:text-emerald-200/70">
                            {row.kelas} · Absen {row.noAbsen}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-medium text-emerald-950 dark:text-emerald-50">
                            {row.mataPelajaran}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-emerald-800/65 dark:text-emerald-200/65">
                            {row.kodeMapel} · KKM {row.kktp}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular">
                          {row.nilaiTugas !== null ? (
                            <span className="font-semibold text-emerald-950 dark:text-emerald-50">
                              {row.nilaiTugas}
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-400">-</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular">
                          {row.nilaiAsesmen !== null ? (
                            <div>
                              <span className="font-semibold text-emerald-950 dark:text-emerald-50">
                                {row.nilaiAsesmen}
                              </span>
                              {row.statusRemidial === "sudah_remidial" && (
                                <span className="block text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">
                                  Remidial
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400">-</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono-tabular">
                          {row.nilaiFinalRapor !== null ? (
                            <span className="text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                              {row.nilaiFinalRapor}
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-400">-</span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {totalTp === 0 ? (
                            <span className="text-xs text-emerald-800/50 dark:text-emerald-200/50">
                              -
                            </span>
                          ) : (
                            <div className="text-xs">
                              <div className="font-mono-tabular font-semibold text-emerald-950 dark:text-emerald-50">
                                {row.tpTercapai.length}/{totalTp} Tuntas
                                {row.tpBelumTercapai.length > 0 && (
                                  <span className="text-amber-700 dark:text-amber-300 font-medium">
                                    {" "}
                                    · {row.tpBelumTercapai.length} Bimbingan
                                  </span>
                                )}
                              </div>
                              {row.tpBelumTercapai.length > 0 && (
                                <div className="text-[11px] font-mono-tabular text-amber-800/80 dark:text-amber-200/80 truncate max-w-[180px]">
                                  {row.tpBelumTercapai.map((t) => t.kodeTP).join(", ")}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setCopiedKey(null);
                              setSelectedEntry(row);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-600/25 hover:bg-emerald-500/10 text-xs font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                          >
                            <Eye size={13} />
                            <span>Detail</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : /* VIEW 2: LEGER, SIKAP & PERINGKAT */
      filteredLegerRows.length === 0 ? (
        <div className="liquid-glass rounded-3xl p-10 text-center space-y-2">
          <Trophy size={26} className="mx-auto text-emerald-600/55" />
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
            Belum ada data Leger &amp; Peringkat sesuai filter.
          </p>
        </div>
      ) : (
        <div className="rounded-3xl liquid-glass overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-emerald-900/10 dark:border-white/10 text-[11px] uppercase tracking-wider text-emerald-800/70 dark:text-emerald-200/70 bg-emerald-500/4">
                  <th className="py-3 px-3 font-semibold text-center whitespace-nowrap">
                    Peringkat
                  </th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Siswa</th>
                  {legerData.subjectColumns.map((col) => (
                    <th
                      key={col}
                      className="py-3 px-2.5 font-semibold text-center min-w-[82px]"
                    >
                      <span className="line-clamp-2">{col}</span>
                    </th>
                  ))}
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">
                    Total
                  </th>
                  <th className="py-3 px-3 font-semibold text-right whitespace-nowrap">
                    Rata-Rata
                  </th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Predikat</th>
                  <th className="py-3 px-3 font-semibold min-w-[140px] whitespace-nowrap">
                    Sikap (7 Aspek)
                  </th>
                  <th className="py-3 px-3 font-semibold min-w-[240px]">
                    Catatan Wali Kelas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/8 dark:divide-white/8">
                {filteredLegerRows.map((row) => {
                  const activeNote = getActiveLegerNote(row);
                  const rowCopyId = `leger-row-${row.studentId}`;
                  const vals = ATTITUDE_CRITERIA_LIST.map(
                    (c) => row.penilaianSikap[c.key]
                  ).filter(Boolean);
                  const sbCount = vals.filter((v) => v === "sangat_baik").length;
                  const bCount = vals.filter((v) => v === "baik").length;
                  const pbCount = vals.filter((v) => v === "perlu_bimbingan").length;

                  return (
                    <tr key={row.studentId} className="hover:bg-emerald-500/4 align-middle">
                      <td className="py-2.5 px-3 text-center">
                        {row.peringkat !== null ? (
                          <span
                            className={`inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-lg font-mono-tabular text-xs font-extrabold ${
                              row.peringkat === 1
                                ? "bg-amber-400/25 text-amber-800 dark:text-amber-200 border border-amber-500/40"
                                : row.peringkat <= 3
                                ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35"
                                : "text-emerald-900 dark:text-emerald-100"
                            }`}
                          >
                            #{row.peringkat}
                          </span>
                        ) : (
                          <span className="text-xs text-zinc-400">-</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-emerald-950 dark:text-emerald-50">
                          {row.namaSiswa}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-emerald-800/70 dark:text-emerald-200/70">
                          {row.kelas} · Absen {row.noAbsen}
                        </div>
                      </td>

                      {legerData.subjectColumns.map((col) => {
                        const entry = row.subjectValues[col];
                        if (!entry || entry.nilaiFinalRapor === null) {
                          return (
                            <td
                              key={col}
                              className="py-2.5 px-2.5 text-center text-xs text-zinc-400"
                            >
                              -
                            </td>
                          );
                        }
                        return (
                          <td key={col} className="py-2.5 px-2.5 text-center font-mono-tabular">
                            <button
                              type="button"
                              onClick={() => {
                                setCopiedKey(null);
                                setSelectedEntry(entry);
                              }}
                              title="Klik untuk detail capaian TP mapel ini"
                              className="px-2 py-0.5 rounded-lg hover:bg-emerald-500/15 font-bold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                            >
                              {entry.nilaiFinalRapor}
                            </button>
                          </td>
                        );
                      })}

                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-emerald-950 dark:text-emerald-50">
                        {row.totalNilaiRapor || "-"}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-300">
                        {row.rataRataRapor || "-"}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap text-xs font-semibold text-emerald-900 dark:text-emerald-100">
                        {row.predikat}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="text-[11px] font-mono-tabular font-semibold text-emerald-950 dark:text-emerald-50">
                          {vals.length}/7 Aspek
                          {vals.length > 0 && (
                            <span className="font-normal text-emerald-800/75 dark:text-emerald-200/75">
                              {" "}
                              · SB:{sbCount} B:{bCount}
                              {pbCount > 0 ? ` PB:${pbCount}` : ""}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCopiedKey(null);
                            setSelectedLegerStudentId(row.studentId);
                          }}
                          className="mt-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                        >
                          {vals.length > 0 ? "Ubah Sikap" : "+ Nilai Sikap"}
                        </button>
                      </td>

                      <td className="py-2.5 px-3 min-w-[240px] max-w-[320px]">
                        <p className="text-[11px] leading-relaxed text-emerald-950/90 dark:text-emerald-50/90 line-clamp-2">
                          {activeNote}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyLegerNote(row, false, rowCopyId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            {copiedKey === rowCopyId ? <Check size={11} /> : <Copy size={11} />}
                            <span>{copiedKey === rowCopyId ? "Tersalin" : "Salin"}</span>
                          </button>
                          <span className="text-emerald-800/30">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCopiedKey(null);
                              setSelectedLegerStudentId(row.studentId);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 hover:underline cursor-pointer"
                          >
                            <Eye size={11} />
                            <span>Edit / Detail</span>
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

      {/* Download Rekap Nilai Menu Modal */}
      {downloadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-emerald-500/15">
              <div>
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Unduh Rekap Nilai Rapor (CSV / Excel)
                </div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50 mt-0.5">
                  Pilih Format Rekap Nilai
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
                aria-label="Tutup menu download"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-emerald-500/6 border border-emerald-500/20 p-4">
              <div>
                <label className="block text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                  Cakupan Kelas
                </label>
                <select
                  value={downloadClassScope}
                  onChange={(e) => setDownloadClassScope(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs font-semibold text-emerald-950 dark:text-emerald-50"
                >
                  <option value="ALL">Semua Kelas</option>
                  {STANDARD_CLASSES.map((kls) => (
                    <option key={kls} value={kls}>
                      {kls}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
                  Pilihan Mapel (Rekap Per Mapel)
                </label>
                <select
                  value={effectiveDownloadSubject}
                  onChange={(e) => setDownloadSubjectChoice(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs font-semibold text-emerald-950 dark:text-emerald-50"
                >
                  {subjectNames.map((nama) => (
                    <option key={nama} value={nama}>
                      {nama}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {downloadFeedback && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-100 flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{downloadFeedback}</span>
              </div>
            )}

            <div className="space-y-3">
              <div className="rounded-2xl border border-emerald-600/20 bg-white/75 dark:bg-emerald-950/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-2">
                    <Trophy size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Leger Semua Mapel &amp; Peringkat Kelas</span>
                  </div>
                  <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    Tabel menyamping per siswa beserta total, rata-rata, sikap 7 aspek, dan catatan wali kelas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadLegerAllSubjectsWithRank}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Unduh Leger</span>
                </button>
              </div>

              <div className="rounded-2xl border border-emerald-600/20 bg-white/75 dark:bg-emerald-950/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-2">
                    <ListOrdered size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Rekap Peringkat Siswa</span>
                  </div>
                  <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    Urutan peringkat kelas berdasarkan rata-rata rapor, sikap, dan catatan global.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadRankingSummary}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Unduh Ranking</span>
                </button>
              </div>

              <div className="rounded-2xl border border-emerald-600/20 bg-white/75 dark:bg-emerald-950/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-2">
                    <FileSpreadsheet size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Rekap Lengkap Semua Mapel</span>
                  </div>
                  <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    Rincian Tugas, Asesmen, Final Rapor, TP Tercapai/Bimbingan, dan deskripsi capaian.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadFullDetailAllSubjects}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-600/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Unduh Lengkap</span>
                </button>
              </div>

              <div className="rounded-2xl border border-emerald-600/20 bg-white/75 dark:bg-emerald-950/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-2">
                    <Award size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      Rekap Per Mapel ({effectiveDownloadSubject || "Pilih Mapel"})
                    </span>
                  </div>
                  <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    Peringkat khusus 1 mata pelajaran lengkap dengan Tugas, Asesmen, dan Final Rapor.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!effectiveDownloadSubject}
                  onClick={handleDownloadPerSubjectRanked}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-600/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-45"
                >
                  <Download size={14} />
                  <span>Unduh Per Mapel</span>
                </button>
              </div>

              <div className="rounded-2xl border border-emerald-600/20 bg-white/75 dark:bg-emerald-950/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center gap-2">
                    <Copy size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Format Siap Tempel e-Rapor</span>
                  </div>
                  <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    Nilai Rapor beserta deskripsi kompetensi tercapai dan perlu bimbingan per mapel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadERaporFormat}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-600/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Download size={14} />
                  <span>Unduh e-Rapor</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal (Per Mapel) */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-emerald-500/15">
              <div>
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Detail Nilai Rapor · {selectedEntry.kelas} · Absen {selectedEntry.noAbsen}
                </div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedEntry.namaSiswa} — {selectedEntry.mataPelajaran}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
                aria-label="Tutup detail nilai raport"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  TUGAS (40%)
                </div>
                <div className="text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedEntry.nilaiTugas ?? "-"}
                </div>
              </div>

              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  ASESMEN (60%)
                </div>
                <div className="text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedEntry.nilaiAsesmen ?? "-"}
                </div>
              </div>

              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  KKM MAPEL
                </div>
                <div className="text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedEntry.kktp}
                </div>
              </div>

              <div className="rounded-2xl bg-emerald-600/15 border border-emerald-600/30 p-3">
                <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                  FINAL RAPOR
                </div>
                <div className="text-2xl font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {selectedEntry.nilaiFinalRapor ?? "-"}
                </div>
              </div>
            </div>

            {selectedEntry.skorGabunganMentah !== null && (
              <div className="text-xs text-emerald-800/80 dark:text-emerald-200/80 rounded-2xl bg-emerald-500/8 border border-emerald-500/20 px-3.5 py-2.5">
                Skor mentah gabungan:{" "}
                <span className="font-mono-tabular font-bold">
                  {selectedEntry.skorGabunganMentah}
                </span>{" "}
                &rarr; Dikalibrasi menjadi Nilai Final Rapor{" "}
                <span className="font-mono-tabular font-bold">
                  {selectedEntry.nilaiFinalRapor}
                </span>
                .
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-emerald-50/75 dark:bg-emerald-950/45 border border-emerald-500/25 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-900 dark:text-emerald-100">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                    TP Tercapai
                  </span>
                  <span className="font-mono-tabular">{selectedEntry.tpTercapai.length} TP</span>
                </div>
                {selectedEntry.tpTercapai.length === 0 ? (
                  <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70">
                    Belum ada TP yang tercapai pada komponen ini.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedEntry.tpTercapai.map((tp) => (
                      <li
                        key={tp.kodeTP}
                        className="text-xs flex items-start justify-between gap-2 pb-2 border-b border-emerald-500/15 last:border-b-0 last:pb-0"
                      >
                        <div>
                          <div className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                            {tp.kodeTP}
                          </div>
                          <div className="text-emerald-950 dark:text-emerald-50 leading-snug">
                            {tp.deskripsiTP}
                          </div>
                        </div>
                        <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                          {tp.persentase}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-500/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-950 dark:text-amber-100">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400" />
                    TP Perlu Bimbingan
                  </span>
                  <span className="font-mono-tabular">
                    {selectedEntry.tpBelumTercapai.length} TP
                  </span>
                </div>
                {selectedEntry.tpBelumTercapai.length === 0 ? (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200">
                    Semua TP telah dikuasai dengan baik.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {selectedEntry.tpBelumTercapai.map((tp) => (
                      <li
                        key={tp.kodeTP}
                        className="text-xs flex items-start justify-between gap-2 pb-2 border-b border-amber-500/15 last:border-b-0 last:pb-0"
                      >
                        <div>
                          <div className="font-mono-tabular font-bold text-amber-800 dark:text-amber-300">
                            {tp.kodeTP}
                          </div>
                          <div className="text-amber-950 dark:text-amber-50 leading-snug">
                            {tp.deskripsiTP}
                          </div>
                        </div>
                        <span className="font-mono-tabular font-bold text-red-700 dark:text-red-300 shrink-0">
                          {tp.persentase}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white/75 dark:bg-emerald-950/50 border border-emerald-600/15 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-emerald-900 dark:text-emerald-100">
                  Deskripsi Capaian Kompetensi (e-Rapor)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopySubject("deskripsi", selectedEntry)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {copiedKey === "subj-deskripsi" ? <Check size={12} /> : <Copy size={12} />}
                    <span>
                      {copiedKey === "subj-deskripsi" ? "Tersalin!" : "Salin Deskripsi"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopySubject("lengkap", selectedEntry)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-600/25 hover:bg-emerald-500/10 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                  >
                    {copiedKey === "subj-lengkap" ? <Check size={12} /> : <Copy size={12} />}
                    <span>
                      {copiedKey === "subj-lengkap" ? "Tersalin!" : "Salin Ringkasan"}
                    </span>
                  </button>
                </div>
              </div>
              <p className="text-xs text-emerald-950 dark:text-emerald-50 leading-relaxed select-all">
                {selectedEntry.deskripsiCapaian}
              </p>
            </div>

            <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-100">
              <span>
                Catatan wali kelas dikelola secara global di menu Leger &amp; Peringkat.
              </span>
              <button
                type="button"
                onClick={() => {
                  const target = legerData.rows.find(
                    (r) => r.studentId === selectedEntry.studentId
                  );
                  setSelectedEntry(null);
                  setSubView("leger_peringkat");
                  if (target) {
                    setCopiedKey(null);
                    setSelectedLegerStudentId(target.studentId);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                Buka Catatan Leger
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Keterangan, Sikap & Catatan Rapor Global (Leger) */}
      {selectedLegerStudent && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="liquid-glass-strong rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-emerald-500/15">
              <div>
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Keterangan Nilai Leger · {selectedLegerStudent.kelas} · Absen{" "}
                  {selectedLegerStudent.noAbsen}
                </div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedLegerStudent.namaSiswa}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLegerStudentId(null)}
                className="p-2 rounded-xl hover:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 cursor-pointer"
                aria-label="Tutup keterangan nilai leger"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  PERINGKAT
                </div>
                <div className="text-xl font-extrabold font-mono-tabular text-amber-700 dark:text-amber-300 mt-0.5">
                  {selectedLegerStudent.peringkat ? `#${selectedLegerStudent.peringkat}` : "-"}
                </div>
              </div>

              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  TOTAL NILAI
                </div>
                <div className="text-xl font-bold font-mono-tabular text-emerald-950 dark:text-emerald-50 mt-0.5">
                  {selectedLegerStudent.totalNilaiRapor || "-"}
                </div>
              </div>

              <div className="rounded-2xl bg-emerald-600/15 border border-emerald-600/30 p-3">
                <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                  RATA-RATA
                </div>
                <div className="text-2xl font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {selectedLegerStudent.rataRataRapor || "-"}
                </div>
              </div>

              <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/50 border border-emerald-600/15 p-3">
                <div className="text-[11px] font-medium text-emerald-800/70 dark:text-emerald-200/70">
                  PREDIKAT
                </div>
                <div className="text-sm font-bold text-emerald-950 dark:text-emerald-50 mt-1.5">
                  {selectedLegerStudent.predikat}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white/70 dark:bg-emerald-950/45 border border-emerald-600/15 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-900 dark:text-emerald-100">
                <span>Ringkasan Nilai Seluruh Mata Pelajaran</span>
                <span className="font-mono-tabular">
                  {selectedLegerStudent.totalTpTercapai} TP Tercapai ·{" "}
                  {selectedLegerStudent.totalTpBelumTercapai} Bimbingan
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.values(selectedLegerStudent.subjectValues).map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl bg-emerald-500/8 border border-emerald-500/15 px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate font-medium text-emerald-950 dark:text-emerald-50">
                      {item.mataPelajaran}
                    </span>
                    <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                      {item.nilaiFinalRapor ?? "-"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Penilaian Sikap & Karakter di Kelas (7 Kriteria) */}
            <div className="rounded-2xl bg-white/75 dark:bg-emerald-950/45 border border-emerald-600/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50">
                    Penilaian Sikap &amp; Karakter di Kelas (7 Kriteria)
                  </div>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                    Pilihan sikap otomatis dimasukkan ke Catatan Wali Kelas e-Rapor di bawah.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSetAllAttitudeBaik(selectedLegerStudent.studentId)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600/12 hover:bg-emerald-600/22 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                  >
                    Tandai Semua Baik
                  </button>
                  {Object.values(selectedLegerStudent.penilaianSikap).some(Boolean) && (
                    <button
                      type="button"
                      onClick={() => handleResetAttitude(selectedLegerStudent.studentId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-600/20 hover:bg-emerald-500/10 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                    >
                      <RotateCcw size={11} />
                      <span>Reset Sikap</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-emerald-900/10 dark:divide-white/10 rounded-xl border border-emerald-900/10 dark:border-white/10 overflow-hidden bg-white/60 dark:bg-emerald-950/35">
                {ATTITUDE_CRITERIA_LIST.map((crit) => {
                  const activeRating = selectedLegerStudent.penilaianSikap[crit.key];
                  return (
                    <div
                      key={crit.key}
                      className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                          {crit.aspek}
                        </div>
                        <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                          {crit.halDiamati}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(
                          [
                            {
                              val: "sangat_baik" as const,
                              label: "Sangat Baik",
                              activeCls: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
                            },
                            {
                              val: "baik" as const,
                              label: "Baik",
                              activeCls: "bg-sky-600 text-white border-sky-600 shadow-xs",
                            },
                            {
                              val: "perlu_bimbingan" as const,
                              label: "Perlu Bimbingan",
                              activeCls: "bg-amber-600 text-white border-amber-600 shadow-xs",
                            },
                          ]
                        ).map((opt) => {
                          const isSelected = activeRating === opt.val;
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              onClick={() =>
                                handleToggleAttitudeAspect(
                                  selectedLegerStudent.studentId,
                                  selectedLegerStudent.penilaianSikap,
                                  crit.key,
                                  opt.val
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? opt.activeCls
                                  : "bg-white/70 dark:bg-emerald-950/50 border-emerald-900/15 dark:border-white/15 text-emerald-900/75 dark:text-emerald-100/75 hover:bg-emerald-500/10"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Catatan Rapor Global */}
            <div className="rounded-2xl bg-emerald-500/8 dark:bg-emerald-950/55 border border-emerald-600/25 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-emerald-950 dark:text-emerald-50">
                    Catatan Rapor Global (Keterangan Leger · Siap Salin ke e-Rapor)
                  </div>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                    Menggabungkan perkembangan belajar serta penilaian sikap &amp; karakter di kelas.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {customLegerNotes[selectedLegerStudent.studentId] !== undefined && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomLegerNotes((prev) => {
                          const next = { ...prev };
                          delete next[selectedLegerStudent.studentId];
                          return next;
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-600/20 hover:bg-emerald-500/10 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                    >
                      <RotateCcw size={11} />
                      <span>Reset</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyLegerNote(selectedLegerStudent, false, "leger-note")
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
                  >
                    {copiedKey === "leger-note" ? <Check size={13} /> : <Copy size={13} />}
                    <span>
                      {copiedKey === "leger-note"
                        ? "Catatan Tersalin!"
                        : "Salin Catatan e-Rapor"}
                    </span>
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                value={getActiveLegerNote(selectedLegerStudent)}
                onChange={(e) =>
                  setCustomLegerNotes((prev) => ({
                    ...prev,
                    [selectedLegerStudent.studentId]: e.target.value,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-xs text-emerald-950 dark:text-emerald-50 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyLegerNote(selectedLegerStudent, true, "leger-full")
                  }
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-2xl border border-emerald-600/25 hover:bg-emerald-500/12 text-[11px] font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer"
                >
                  {copiedKey === "leger-full" ? <Check size={12} /> : <Copy size={12} />}
                  <span>
                    {copiedKey === "leger-full"
                      ? "Ringkasan Leger Tersalin!"
                      : "Salin Ringkasan + Catatan"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
