import {
  Question,
  StatusRemidial,
  StudentRecord,
  StudentSubmission,
  SubjectConfig,
  TPAnalysisItem,
  TaskSubmission,
} from "../types/cbt";
import { getSubjectClass, isSameClass, normalizeKelas } from "./classAccess";
import { evaluateStudentSubjectSummary } from "./remedial";

export interface ScaledTaskQuestion extends Question {
  bobotSkorAsli: number;
  bobotSkor100: number;
}

/**
 * Menormalkan bobot seluruh soal Tugas menjadi tepat 100 poin
 * secara proporsional terhadap bobot asli masing-masing soal (metode Hamilton).
 */
export function scaleQuestionsToTotal100(questions: Question[]): ScaledTaskQuestion[] {
  if (questions.length === 0) return [];

  const rawWeights = questions.map((q) => Math.max(0.5, Number(q.bobotSkor) || 1));
  const totalRaw = rawWeights.reduce((acc, w) => acc + w, 0);

  const exacts = rawWeights.map((w) => (w / totalRaw) * 100);
  const floors = exacts.map((v) => Math.floor(v));
  const remainders = exacts.map((v, idx) => ({ idx, rem: v - floors[idx] }));

  let remainderPoints = 100 - floors.reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.rem - a.rem);

  const finalWeights = [...floors];
  for (let i = 0; i < remainders.length && remainderPoints > 0; i++) {
    finalWeights[remainders[i].idx] += 1;
    remainderPoints -= 1;
  }

  return questions.map((q, idx) => ({
    ...q,
    bobotSkor: finalWeights[idx],
    bobotSkorAsli: rawWeights[idx],
    bobotSkor100: finalWeights[idx],
  }));
}

const STOPWORDS_ID = new Set([
  "yang",
  "dan",
  "atau",
  "untuk",
  "dari",
  "pada",
  "dengan",
  "adalah",
  "yaitu",
  "agar",
  "karena",
  "sebagai",
  "dalam",
  "oleh",
  "tidak",
  "bukan",
  "akan",
  "sudah",
  "belum",
  "dapat",
  "bisa",
  "juga",
  "serta",
  "secara",
  "antara",
  "setiap",
  "semua",
  "siswa",
  "skor",
  "maksimal",
  "poin",
  "kunci",
  "jawaban",
  "contoh",
  "cara",
  "sebutkan",
  "jelaskan",
  "tuliskan",
]);

function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !STOPWORDS_ID.has(w));
  return Array.from(new Set(words));
}

/**
 * Penilaian cadangan yang adil untuk soal uraian Tugas ketika API AI server tidak aktif.
 * Menggunakan pencocokan kata kunci dari kunci jawaban + rubrik serta kelengkapan jawaban.
 */
export function gradeTaskEssayFallback(
  question: Question,
  answer: string,
  maxScore: number
): {
  skor: number;
  catatanAI: string;
  statusKualitas: "Sangat Baik" | "Baik" | "Cukup" | "Perlu Perbaikan";
} {
  const cleanAns = answer.trim();
  if (!cleanAns) {
    return {
      skor: 0,
      catatanAI: "Siswa belum menuliskan jawaban pada soal uraian Tugas ini.",
      statusKualitas: "Perlu Perbaikan",
    };
  }

  const keyStr = Array.isArray(question.kunciJawaban)
    ? question.kunciJawaban.join(" ")
    : String(question.kunciJawaban || "");
  const keywords = extractKeywords(`${keyStr} ${question.rubrik || ""}`);
  const ansLower = cleanAns.toLowerCase();

  let ratio = 0.6;
  if (keywords.length > 0) {
    const matched = keywords.filter((kw) => ansLower.includes(kw)).length;
    const kwRatio = matched / Math.min(keywords.length, 8);
    const lengthBonus = Math.min(0.25, cleanAns.split(/\s+/).length / 40);
    ratio = Math.min(0.95, Math.max(0.35, kwRatio * 0.75 + lengthBonus));
  } else {
    ratio = Math.min(0.9, Math.max(0.45, cleanAns.length / 80));
  }

  const rawScore = Math.round(maxScore * ratio * 2) / 2;
  const clamped = Math.max(0, Math.min(maxScore, rawScore));
  const pct = maxScore > 0 ? (clamped / maxScore) * 100 : 0;

  const statusKualitas: "Sangat Baik" | "Baik" | "Cukup" | "Perlu Perbaikan" =
    pct >= 85
      ? "Sangat Baik"
      : pct >= 70
      ? "Baik"
      : pct >= 50
      ? "Cukup"
      : "Perlu Perbaikan";

  return {
    skor: clamped,
    catatanAI:
      "Dinilai otomatis berdasarkan kesesuaian kata kunci & kelengkapan rubrik jawaban.",
    statusKualitas,
  };
}

/**
 * Mengonversi skor mentah gabungan (0–100) menjadi Nilai Final Rapor yang:
 * 1. Adil & monotonik (skor lebih tinggi selalu menghasilkan nilai rapor lebih tinggi/setara).
 * 2. Selalu bernilai di atas KKM (minimal KKM + 1).
 * 3. Tidak mencapai nilai maksimal 100 (maksimal 97, menyisakan ruang penguatan).
 *
 * Pemetaan piecewise linear:
 * - [0, kktp)     -> [kktp + 1, kktp + 5)
 * - [kktp, 100]   -> [kktp + 5, 97]
 */
export function computeRaporFinalScore(rawCombined: number, kktp: number): number {
  const safeKkm = Math.max(50, Math.min(94, Math.round(Number(kktp) || 75)));
  const clampedRaw = Math.max(0, Math.min(100, Number(rawCombined) || 0));

  const minAboveKkm = safeKkm + 1;
  const maxRapor = Math.max(minAboveKkm + 2, 97); // Strictly < 100
  const pivotScore = Math.min(maxRapor - 1, safeKkm + 5);

  let mapped: number;
  if (clampedRaw < safeKkm) {
    const progress = safeKkm > 0 ? clampedRaw / safeKkm : 0;
    mapped = minAboveKkm + progress * (pivotScore - minAboveKkm);
  } else {
    const spanRaw = 100 - safeKkm;
    const progress = spanRaw > 0 ? (clampedRaw - safeKkm) / spanRaw : 1;
    mapped = pivotScore + progress * (maxRapor - pivotScore);
  }

  const rounded = Math.round(mapped);
  return Math.max(minAboveKkm, Math.min(maxRapor, rounded));
}

function normalizeTpKey(kodeTP: string): string {
  return kodeTP.trim().toUpperCase().replace(/[.\s]+/g, " ");
}

/**
 * Menggabungkan capaian TP dari hasil Asesmen (60%) dan Tugas (40%)
 * untuk menentukan TP Tercapai dan TP Perlu Bimbingan pada Nilai Rapor.
 */
export function combineTPAnalysisForRaport(
  examTP: TPAnalysisItem[],
  taskTP: TPAnalysisItem[],
  kktp: number
): { tpTercapai: TPAnalysisItem[]; tpBelumTercapai: TPAnalysisItem[] } {
  const tpMap = new Map<
    string,
    {
      kodeTP: string;
      deskripsiTP: string;
      examItem?: TPAnalysisItem;
      taskItem?: TPAnalysisItem;
    }
  >();

  for (const item of examTP) {
    const key = normalizeTpKey(item.kodeTP || "TP");
    const existing = tpMap.get(key);
    if (existing) {
      existing.examItem = item;
    } else {
      tpMap.set(key, {
        kodeTP: item.kodeTP,
        deskripsiTP: item.deskripsiTP,
        examItem: item,
      });
    }
  }

  for (const item of taskTP) {
    const key = normalizeTpKey(item.kodeTP || "TP");
    const existing = tpMap.get(key);
    if (existing) {
      existing.taskItem = item;
      if (!existing.deskripsiTP && item.deskripsiTP) {
        existing.deskripsiTP = item.deskripsiTP;
      }
    } else {
      tpMap.set(key, {
        kodeTP: item.kodeTP,
        deskripsiTP: item.deskripsiTP,
        taskItem: item,
      });
    }
  }

  const merged: TPAnalysisItem[] = [];
  tpMap.forEach((entry) => {
    const hasExam = Boolean(entry.examItem);
    const hasTask = Boolean(entry.taskItem);

    let persentase = 0;
    if (hasExam && hasTask) {
      persentase = Math.round(
        entry.examItem!.persentase * 0.6 + entry.taskItem!.persentase * 0.4
      );
    } else if (hasExam) {
      persentase = entry.examItem!.persentase;
    } else if (hasTask) {
      persentase = entry.taskItem!.persentase;
    }

    const skorDiperoleh =
      Math.round(
        ((entry.examItem?.skorDiperoleh || 0) + (entry.taskItem?.skorDiperoleh || 0)) * 10
      ) / 10;
    const bobotMaksimal =
      (entry.examItem?.bobotMaksimal || 0) + (entry.taskItem?.bobotMaksimal || 0);

    merged.push({
      kodeTP: entry.kodeTP,
      deskripsiTP: entry.deskripsiTP || "Tujuan Pembelajaran",
      skorDiperoleh,
      bobotMaksimal,
      persentase,
      tercapai: persentase >= kktp,
    });
  });

  merged.sort((a, b) => a.kodeTP.localeCompare(b.kodeTP, "id", { numeric: true }));

  return {
    tpTercapai: merged.filter((tp) => tp.tercapai),
    tpBelumTercapai: merged.filter((tp) => !tp.tercapai),
  };
}

export interface RaporGradeEntry {
  key: string;
  studentId: string;
  namaSiswa: string;
  kelas: string;
  noAbsen: number;
  mataPelajaran: string;
  kodeMapel: string;
  kktp: number;
  nilaiTugas: number | null;
  jumlahTugasDikerjakan: number;
  nilaiAsesmen: number | null;
  nilaiAsesmenAwal: number | null;
  statusRemidial: StatusRemidial | null;
  skorGabunganMentah: number | null;
  nilaiFinalRapor: number | null;
  tpTercapai: TPAnalysisItem[];
  tpBelumTercapai: TPAnalysisItem[];
  kelengkapan: "lengkap" | "hanya_asesmen" | "hanya_tugas" | "belum_ada";
  deskripsiCapaian: string;
}

function buildCapaianNarration(
  namaSiswa: string,
  nilaiFinal: number | null,
  tpTercapai: TPAnalysisItem[],
  tpBelumTercapai: TPAnalysisItem[],
  mataPelajaran: string
): string {
  if (nilaiFinal === null) {
    return `Ananda ${namaSiswa} belum memiliki data nilai Tugas maupun Asesmen pada mata pelajaran ${mataPelajaran}.`;
  }

  const predikat =
    nilaiFinal >= 90
      ? "sangat baik"
      : nilaiFinal >= 82
      ? "baik"
      : "cukup baik";

  const okCodes = tpTercapai.map((tp) => `${tp.kodeTP} (${tp.deskripsiTP})`).slice(0, 3);
  const badCodes = tpBelumTercapai.map((tp) => `${tp.kodeTP} (${tp.deskripsiTP})`).slice(0, 3);

  const parts: string[] = [];
  if (okCodes.length > 0) {
    parts.push(
      `Ananda ${namaSiswa} menunjukkan penguasaan ${predikat} pada ${okCodes.join("; ")}.`
    );
  } else {
    parts.push(
      `Ananda ${namaSiswa} telah mengikuti pembelajaran ${mataPelajaran} dengan capaian nilai akhir ${nilaiFinal}.`
    );
  }

  if (badCodes.length > 0) {
    parts.push(`Perlu bimbingan dan penguatan lebih lanjut pada ${badCodes.join("; ")}.`);
  }

  return parts.join(" ");
}

export function evaluateStudentRaporRow(
  student: StudentRecord,
  subject: SubjectConfig,
  submissions: StudentSubmission[],
  taskSubmissions: TaskSubmission[]
): RaporGradeEntry {
  const normKelas = normalizeKelas(student.kelas);
  const kktp = Number(subject.kktp) || 75;

  const examSummary = evaluateStudentSubjectSummary(student, subject, submissions);

  const matchingTasks = taskSubmissions
    .filter(
      (t) =>
        t.mataPelajaran === subject.nama &&
        (t.studentId === student.id ||
          (t.namaSiswa.trim().toLowerCase() === student.nama.trim().toLowerCase() &&
            isSameClass(t.kelas, normKelas)))
    )
    .sort(
      (a, b) =>
        b.skorAkhir - a.skorAkhir ||
        new Date(b.waktuSelesai).getTime() - new Date(a.waktuSelesai).getTime()
    );

  const bestTask = matchingTasks[0] || null;
  const nilaiTugas = bestTask ? Math.max(0, Math.min(100, Math.round(bestTask.skorAkhir))) : null;
  const nilaiAsesmen = examSummary ? examSummary.nilaiFinal : null;

  let kelengkapan: RaporGradeEntry["kelengkapan"] = "belum_ada";
  let skorGabunganMentah: number | null = null;
  let nilaiFinalRapor: number | null = null;

  if (nilaiTugas !== null && nilaiAsesmen !== null) {
    kelengkapan = "lengkap";
    skorGabunganMentah = Math.round((nilaiTugas * 0.4 + nilaiAsesmen * 0.6) * 10) / 10;
    nilaiFinalRapor = computeRaporFinalScore(skorGabunganMentah, kktp);
  } else if (nilaiAsesmen !== null) {
    kelengkapan = "hanya_asesmen";
    skorGabunganMentah = nilaiAsesmen;
    nilaiFinalRapor = computeRaporFinalScore(skorGabunganMentah, kktp);
  } else if (nilaiTugas !== null) {
    kelengkapan = "hanya_tugas";
    skorGabunganMentah = nilaiTugas;
    nilaiFinalRapor = computeRaporFinalScore(skorGabunganMentah, kktp);
  }

  const examTP = examSummary
    ? [...examSummary.tpTercapai, ...examSummary.tpBelumTercapai]
    : [];
  const taskTP = bestTask?.analisisTP || [];
  const { tpTercapai, tpBelumTercapai } = combineTPAnalysisForRaport(examTP, taskTP, kktp);

  const deskripsiCapaian = buildCapaianNarration(
    student.nama,
    nilaiFinalRapor,
    tpTercapai,
    tpBelumTercapai,
    subject.nama
  );

  return {
    key: `${student.id}::${subject.id}`,
    studentId: student.id,
    namaSiswa: student.nama,
    kelas: normKelas,
    noAbsen: student.noAbsen,
    mataPelajaran: subject.nama,
    kodeMapel: subject.kode,
    kktp,
    nilaiTugas,
    jumlahTugasDikerjakan: matchingTasks.length,
    nilaiAsesmen,
    nilaiAsesmenAwal: examSummary?.nilaiAwal ?? null,
    statusRemidial: examSummary?.statusRemidial ?? null,
    skorGabunganMentah,
    nilaiFinalRapor,
    tpTercapai,
    tpBelumTercapai,
    kelengkapan,
    deskripsiCapaian,
  };
}

export function buildAllRaporRows(
  students: StudentRecord[],
  subjects: SubjectConfig[],
  submissions: StudentSubmission[],
  taskSubmissions: TaskSubmission[],
  includeIncomplete = false
): RaporGradeEntry[] {
  const rows: RaporGradeEntry[] = [];

  for (const student of students) {
    const stuKelas = normalizeKelas(student.kelas);
    const studentSubjects = subjects.filter(
      (s) => s.aktif && isSameClass(getSubjectClass(s), stuKelas)
    );

    for (const subj of studentSubjects) {
      const entry = evaluateStudentRaporRow(student, subj, submissions, taskSubmissions);
      if (includeIncomplete || entry.kelengkapan !== "belum_ada") {
        rows.push(entry);
      }
    }
  }

  return rows.sort(
    (a, b) =>
      a.kelas.localeCompare(b.kelas) ||
      a.noAbsen - b.noAbsen ||
      a.mataPelajaran.localeCompare(b.mataPelajaran)
  );
}

export interface StudentLegerEntry {
  studentId: string;
  namaSiswa: string;
  kelas: string;
  noAbsen: number;
  subjectValues: Record<string, RaporGradeEntry>;
  jumlahMapelAktif: number;
  jumlahMapelDinilai: number;
  totalNilaiRapor: number;
  rataRataRapor: number;
  totalTpTercapai: number;
  totalTpBelumTercapai: number;
  peringkat: number | null;
  predikat: string;
  catatanUmumERapor: string;
}

export function buildStudentLegerAndRanks(
  students: StudentRecord[],
  subjects: SubjectConfig[],
  submissions: StudentSubmission[],
  taskSubmissions: TaskSubmission[],
  filterClass: string = "ALL"
): {
  subjectColumns: string[];
  rows: StudentLegerEntry[];
} {
  const activeSubjects = subjects.filter((s) => s.aktif);
  const relevantStudents = students.filter(
    (st) => filterClass === "ALL" || normalizeKelas(st.kelas) === filterClass
  );

  const colSet = new Set<string>();
  for (const s of activeSubjects) {
    if (filterClass === "ALL" || isSameClass(getSubjectClass(s), filterClass)) {
      colSet.add(s.nama);
    }
  }
  const subjectColumns = Array.from(colSet);

  const rawRows: StudentLegerEntry[] = relevantStudents.map((student) => {
    const stuKelas = normalizeKelas(student.kelas);
    const stuSubjects = activeSubjects.filter((s) =>
      isSameClass(getSubjectClass(s), stuKelas)
    );

    const subjectValues: Record<string, RaporGradeEntry> = {};
    let totalNilai = 0;
    let countDinilai = 0;
    let totalOk = 0;
    let totalNeed = 0;

    for (const subj of stuSubjects) {
      const entry = evaluateStudentRaporRow(student, subj, submissions, taskSubmissions);
      subjectValues[subj.nama] = entry;
      if (entry.nilaiFinalRapor !== null) {
        totalNilai += entry.nilaiFinalRapor;
        countDinilai += 1;
      }
      totalOk += entry.tpTercapai.length;
      totalNeed += entry.tpBelumTercapai.length;
    }

    const avg = countDinilai > 0 ? Math.round((totalNilai / countDinilai) * 100) / 100 : 0;
    const predikat =
      countDinilai === 0
        ? "Belum Dinilai"
        : avg >= 90
        ? "Sangat Baik"
        : avg >= 82
        ? "Baik"
        : "Cukup Baik";

    return {
      studentId: student.id,
      namaSiswa: student.nama,
      kelas: stuKelas,
      noAbsen: student.noAbsen,
      subjectValues,
      jumlahMapelAktif: stuSubjects.length,
      jumlahMapelDinilai: countDinilai,
      totalNilaiRapor: totalNilai,
      rataRataRapor: avg,
      totalTpTercapai: totalOk,
      totalTpBelumTercapai: totalNeed,
      peringkat: null,
      predikat,
      catatanUmumERapor: "",
    };
  });

  // Hitung peringkat secara adil per kelas
  const byClass = new Map<string, StudentLegerEntry[]>();
  for (const r of rawRows) {
    const arr = byClass.get(r.kelas) || [];
    arr.push(r);
    byClass.set(r.kelas, arr);
  }

  byClass.forEach((classRows) => {
    const ranked = [...classRows]
      .filter((r) => r.jumlahMapelDinilai > 0)
      .sort(
        (a, b) =>
          b.rataRataRapor - a.rataRataRapor ||
          b.totalNilaiRapor - a.totalNilaiRapor ||
          b.totalTpTercapai - a.totalTpTercapai ||
          a.noAbsen - b.noAbsen
      );

    let currentRank = 0;
    for (let i = 0; i < ranked.length; i++) {
      if (
        i === 0 ||
        ranked[i].rataRataRapor !== ranked[i - 1].rataRataRapor ||
        ranked[i].totalNilaiRapor !== ranked[i - 1].totalNilaiRapor
      ) {
        currentRank = i + 1;
      }
      ranked[i].peringkat = currentRank;
    }
  });

  // Susun Catatan Rapor global per siswa untuk Keterangan Nilai Leger
  for (const row of rawRows) {
    if (row.jumlahMapelDinilai === 0) {
      row.catatanUmumERapor = `Ananda ${row.namaSiswa} belum memiliki data nilai Tugas maupun Asesmen pada seluruh mata pelajaran. Diperlukan pendampingan agar seluruh aktivitas evaluasi dapat segera dilengkapi.`;
      continue;
    }

    const scoredEntries = Object.values(row.subjectValues)
      .filter((e) => e.nilaiFinalRapor !== null)
      .sort((a, b) => (b.nilaiFinalRapor || 0) - (a.nilaiFinalRapor || 0));

    const topSubjects = scoredEntries
      .slice(0, 2)
      .map((e) => `${e.mataPelajaran} (${e.nilaiFinalRapor})`)
      .join(" dan ");

    const guidanceSubjects = scoredEntries
      .filter((e) => e.tpBelumTercapai.length > 0)
      .map((e) => e.mataPelajaran)
      .slice(0, 2);

    const rankText =
      row.peringkat !== null ? ` dan meraih peringkat #${row.peringkat} di ${row.kelas}` : "";

    const strengthPart = topSubjects
      ? ` Capaian paling menonjol terlihat pada mata pelajaran ${topSubjects}, dengan total ${row.totalTpTercapai} TP telah tercapai.`
      : ` Sebanyak ${row.totalTpTercapai} TP telah tercapai.`;

    const guidancePart =
      row.totalTpBelumTercapai > 0
        ? ` Untuk peningkatan ke depan, Ananda perlu bimbingan serta penguatan pada ${row.totalTpBelumTercapai} TP${
            guidanceSubjects.length > 0 ? ` khususnya di ${guidanceSubjects.join(" dan ")}` : ""
          }.`
        : ` Seluruh TP pada mata pelajaran yang dinilai telah dikuasai dengan baik. Pertahankan semangat dan kemandirian belajar Ananda!`;

    row.catatanUmumERapor = `Ananda ${row.namaSiswa} menunjukkan capaian belajar ${row.predikat.toLowerCase()} secara keseluruhan dengan rata-rata nilai rapor ${row.rataRataRapor} (${row.jumlahMapelDinilai}/${row.jumlahMapelAktif} mapel)${rankText}.${strengthPart}${guidancePart}`;
  }

  rawRows.sort(
    (a, b) =>
      a.kelas.localeCompare(b.kelas) ||
      (a.peringkat ?? 9999) - (b.peringkat ?? 9999) ||
      a.noAbsen - b.noAbsen
  );

  return { subjectColumns, rows: rawRows };
}

