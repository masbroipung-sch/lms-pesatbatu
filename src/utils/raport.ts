import {
  AttitudeAspectKey,
  AttitudeRating,
  Question,
  StatusRemidial,
  StudentAttitudeAssessment,
  StudentRecord,
  StudentSubmission,
  SubjectConfig,
  TPAnalysisItem,
  TaskSubmission,
  TipeSoal,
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

export interface AttitudeCriteriaDef {
  key: AttitudeAspectKey;
  aspek: string;
  halDiamati: string;
  nounPhrases: [string, string];
}

export const ATTITUDE_CRITERIA_LIST: AttitudeCriteriaDef[] = [
  {
    key: "kedisiplinan",
    aspek: "Kedisiplinan",
    halDiamati: "Ketepatan waktu dan kepatuhan terhadap aturan",
    nounPhrases: [
      "kedisiplinan waktu dan kepatuhan aturan",
      "ketepatan waktu dan ketaatan aturan",
    ],
  },
  {
    key: "tanggungJawab",
    aspek: "Tanggung jawab",
    halDiamati: "Menyelesaikan tugas dan menjaga perlengkapan",
    nounPhrases: [
      "tanggung jawab tugas dan menjaga perlengkapan",
      "penyelesaian tugas dan penjagaan perlengkapan",
    ],
  },
  {
    key: "kemandirian",
    aspek: "Kemandirian",
    halDiamati: "Mampu mengerjakan kegiatan tanpa selalu bergantung pada orang lain",
    nounPhrases: [
      "kemandirian mengerjakan kegiatan belajar",
      "kemandirian tanpa bergantung pada orang lain",
    ],
  },
  {
    key: "sosial",
    aspek: "Sosial",
    halDiamati: "Kerja sama, kepedulian, dan menghargai teman",
    nounPhrases: [
      "kerja sama, kepedulian, dan menghargai teman",
      "kepedulian dan kerja sama antarteman",
    ],
  },
  {
    key: "percayaDiri",
    aspek: "Percaya diri",
    halDiamati: "Berani bertanya dan menyampaikan pendapat",
    nounPhrases: [
      "keberanian bertanya dan menyampaikan pendapat",
      "kepercayaan diri saat bertanya maupun berpendapat",
    ],
  },
  {
    key: "kebiasaanBelajar",
    aspek: "Kebiasaan belajar",
    halDiamati: "Fokus, ketekunan, dan kemauan belajar",
    nounPhrases: [
      "fokus, ketekunan, dan kemauan belajar",
      "ketekunan dan fokus saat belajar",
    ],
  },
  {
    key: "karakter",
    aspek: "Karakter",
    halDiamati: "Sopan santun, kejujuran, dan sikap positif",
    nounPhrases: [
      "sopan santun, kejujuran, dan perilaku positif",
      "kesantunan, kejujuran, dan perilaku positif",
    ],
  },
];

export const ATTITUDE_RATING_LABELS: Record<AttitudeRating, string> = {
  sangat_baik: "Sangat Baik",
  baik: "Baik",
  perlu_bimbingan: "Perlu Bimbingan",
};

export function formatAttitudeSummaryText(
  penilaianSikap?: StudentAttitudeAssessment
): string {
  if (!penilaianSikap) return "Belum diamati";
  const parts: string[] = [];
  for (const item of ATTITUDE_CRITERIA_LIST) {
    const rating = penilaianSikap[item.key];
    if (rating) {
      parts.push(`${item.aspek}: ${ATTITUDE_RATING_LABELS[rating]}`);
    }
  }
  return parts.length > 0 ? parts.join("; ") : "Belum diamati";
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
  penilaianSikap: StudentAttitudeAssessment;
  catatanUmumERapor: string;
}

export interface WaliKelasNoteContext {
  student: StudentRecord;
  subjectValues: Record<string, RaporGradeEntry>;
  jumlahMapelAktif: number;
  jumlahMapelDinilai: number;
  totalTpTercapai: number;
  totalTpBelumTercapai: number;
  studentSubmissions: StudentSubmission[];
  studentTaskSubmissions: TaskSubmission[];
}

function stableVariantIndex(seedText: string, count: number): number {
  if (count <= 1) return 0;
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % count;
}

function pickVariant(seed: string, variants: string[]): string {
  return variants[stableVariantIndex(seed, variants.length)] || variants[0];
}

function joinAspectPhrases(phrases: string[], connector: string): string {
  if (phrases.length === 0) return "";
  if (phrases.length === 1) return phrases[0];
  return `${phrases[0]} ${connector} ${phrases[1]}`;
}

/**
 * Menghasilkan Catatan Wali Kelas e-Rapor SD sesuai prinsip Panduan Pembelajaran
 * dan Asesmen Kemendikdasmen & e-Rapor SD:
 * - Berbasis data perkembangan nyata & observasi penilaian sikap guru (7 aspek).
 * - Tidak mengulang rincian nilai/deskripsi mata pelajaran dan tidak membandingkan antarsiswa.
 * - Panjang ringkas 2-3 kalimat (~30-55 kata), positif, objektif, santun, dan siap disalin.
 */
export function generateWaliKelasERaporNote(ctx: WaliKelasNoteContext): string {
  const nama = ctx.student.nama.trim() || "Peserta Didik";
  const seed = `${ctx.student.id}::${nama.toLowerCase()}::${ctx.student.noAbsen}`;
  const entries = Object.values(ctx.subjectValues);
  const attitude = ctx.student.penilaianSikap || {};

  // Analisis pengamatan sikap & karakter di kelas (7 aspek)
  const sangatBaikCriteria = ATTITUDE_CRITERIA_LIST.filter(
    (c) => attitude[c.key] === "sangat_baik"
  );
  const baikCriteria = ATTITUDE_CRITERIA_LIST.filter(
    (c) => attitude[c.key] === "baik"
  );
  const guidanceCriteria = ATTITUDE_CRITERIA_LIST.filter(
    (c) => attitude[c.key] === "perlu_bimbingan"
  );
  const positiveCriteria = [...sangatBaikCriteria, ...baikCriteria];
  const hasAttitudeData = positiveCriteria.length > 0 || guidanceCriteria.length > 0;

  const phraseIdx = stableVariantIndex(`${seed}::phrase`, 2);
  const positiveAttitudeClause = joinAspectPhrases(
    positiveCriteria.slice(0, 2).map((c) => c.nounPhrases[phraseIdx]),
    "serta"
  );
  const guidanceAttitudeClause = joinAspectPhrases(
    guidanceCriteria.slice(0, 2).map((c) => c.nounPhrases[phraseIdx]),
    "maupun"
  );

  // Kasus belum ada data nilai tugas maupun asesmen
  if (ctx.jumlahMapelAktif === 0 || ctx.jumlahMapelDinilai === 0) {
    if (hasAttitudeData) {
      if (positiveCriteria.length > 0 && guidanceCriteria.length === 0) {
        return pickVariant(seed, [
          `Di kelas, Ananda ${nama} menunjukkan perkembangan sikap yang baik dalam ${positiveAttitudeClause}. Karena catatan tugas dan asesmen semester ini belum tersedia, diperlukan pendampingan bersama agar aktivitas belajar berikutnya dapat diikuti secara bertahap.`,
          `Selama berinteraksi di kelas, Ananda ${nama} memperlihatkan hal positif dalam ${positiveAttitudeClause}. Mengingat data tugas dan asesmen belum tercatat, kerja sama orang tua diharapkan membantu Ananda melengkapi kegiatan belajar mendatang.`,
        ]);
      }
      if (positiveCriteria.length > 0 && guidanceCriteria.length > 0) {
        return pickVariant(seed, [
          `Di kelas, Ananda ${nama} sudah menunjukkan hal positif dalam ${positiveAttitudeClause}, namun perlu bimbingan bertahap dalam ${guidanceAttitudeClause}. Karena data tugas dan asesmen belum tersedia, pendampingan bersama sangat diperlukan untuk semester mendatang.`,
        ]);
      }
      return pickVariant(seed, [
        `Berdasarkan pengamatan di kelas, Ananda ${nama} masih memerlukan pendampingan dalam hal ${guidanceAttitudeClause}. Karena catatan tugas dan asesmen semester ini belum tersedia, kerja sama orang tua diharapkan mendukung kesiapan belajarnya ke depan.`,
      ]);
    }

    return pickVariant(seed, [
      `Ananda ${nama} belum memiliki catatan keikutsertaan pada kegiatan tugas maupun asesmen selama periode pembelajaran ini. Karena data perkembangan belajar masih terbatas, diperlukan pendampingan bersama antara guru dan orang tua agar Ananda dapat mengikuti aktivitas belajar berikutnya secara bertahap.`,
      `Catatan keikutsertaan Ananda ${nama} pada tugas dan asesmen semester ini belum tersedia dalam data pembelajaran. Kami mengharapkan kerja sama orang tua untuk mendampingi Ananda agar lebih siap mengikuti rangkaian kegiatan belajar pada semester mendatang.`,
    ]);
  }

  // Data aktivitas sangat minimal (hanya 1 mapel dari beberapa mapel aktif) -> hindari asumsi luas
  if (ctx.jumlahMapelAktif > 1 && ctx.jumlahMapelDinilai === 1 && !hasAttitudeData) {
    return pickVariant(seed, [
      `Berdasarkan data pembelajaran yang tersedia, Ananda ${nama} telah menunjukkan kesediaan mengikuti kegiatan belajar pada sebagian aktivitas yang dijadwalkan. Ananda perlu didampingi secara bertahap untuk melengkapi tugas dan asesmen pada mata pelajaran lainnya agar perkembangan belajarnya lebih optimal di semester berikutnya.`,
      `Dari catatan aktivitas yang sudah masuk, Ananda ${nama} mulai terlibat dalam kegiatan pembelajaran yang diikuti. Pendampingan lanjutan diperlukan agar Ananda dapat menyelesaikan rangkaian tugas dan asesmen lainnya secara bertahap pada semester mendatang.`,
    ]);
  }

  const taskSubjectCount = entries.filter((e) => e.nilaiTugas !== null).length;
  const examSubjectCount = entries.filter((e) => e.nilaiAsesmen !== null).length;
  const completeSubjectCount = entries.filter((e) => e.kelengkapan === "lengkap").length;
  const hasCompletedRemedial = entries.some((e) => e.statusRemidial === "sudah_remidial");
  const hasPendingRemedial = entries.some((e) => e.statusRemidial === "perlu_remidial");
  const hasRepeatedPractice = entries.some((e) => e.jumlahTugasDikerjakan > 1);

  const pairedEntries = entries.filter(
    (e) => e.nilaiTugas !== null && e.nilaiAsesmen !== null
  );
  const avgTugasPaired =
    pairedEntries.length > 0
      ? pairedEntries.reduce((acc, e) => acc + (e.nilaiTugas || 0), 0) / pairedEntries.length
      : 0;
  const avgAsesmenPaired =
    pairedEntries.length > 0
      ? pairedEntries.reduce((acc, e) => acc + (e.nilaiAsesmen || 0), 0) / pairedEntries.length
      : 0;
  const isTaskStrongerThanExam =
    pairedEntries.length > 0 && avgTugasPaired - avgAsesmenPaired >= 10;

  const essayDetails = [
    ...ctx.studentSubmissions.flatMap((s) => s.detailJawaban || []),
    ...ctx.studentTaskSubmissions.flatMap((t) => t.detailJawaban || []),
  ].filter((d) => d.tipeSoal === TipeSoal.URAIAN && Boolean(d.statusKualitas));

  const essayGoodCount = essayDetails.filter(
    (d) => d.statusKualitas === "Sangat Baik" || d.statusKualitas === "Baik"
  ).length;
  const hasStrongWrittenAnswers =
    essayDetails.length >= 2 && essayGoodCount / essayDetails.length >= 0.7;

  const academicNeedsImprovement =
    ctx.totalTpBelumTercapai > 0 ||
    hasPendingRemedial ||
    completeSubjectCount < ctx.jumlahMapelAktif;
  const needsImprovement = academicNeedsImprovement || guidanceCriteria.length > 0;

  // Jika guru mengisi pengamatan sikap & karakter di kelas, gabungkan secara terpadu
  if (hasAttitudeData) {
    if (!needsImprovement) {
      return pickVariant(seed, [
        `Ananda ${nama} menunjukkan perkembangan baik dalam ${positiveAttitudeClause} selama di kelas, sekaligus menuntaskan seluruh tugas dan asesmen dengan tertib. Kebiasaan ini mendukung kemajuan belajarnya secara menyeluruh. Pertahankan sikap dan semangat belajar ini pada semester berikutnya.`,
        `Selama semester ini, Ananda ${nama} tampil baik dalam ${positiveAttitudeClause} sekaligus konsisten menyelesaikan seluruh rangkaian tugas dan asesmen. Keterpaduan sikap dan kemandirian belajar tersebut patut diapresiasi. Terus jaga ketekunan ini pada semester mendatang.`,
        `Ananda ${nama} mengikuti pembelajaran di kelas dengan perkembangan baik dalam ${positiveAttitudeClause}, sekaligus menyelesaikan seluruh tugas dan asesmen. Sikap yang terjaga menjadi bekal berharga bagi perkembangannya. Semoga semangat belajar ini terus berlanjut pada semester berikutnya.`,
      ]);
    }

    if (guidanceCriteria.length > 0) {
      if (positiveCriteria.length > 0) {
        if (academicNeedsImprovement) {
          return pickVariant(seed, [
            `Ananda ${nama} menunjukkan perkembangan baik di kelas dalam ${positiveAttitudeClause}. Untuk hasil yang lebih optimal, Ananda perlu dibimbing dalam ${guidanceAttitudeClause}, sekaligus penguatan materi belajar secara bertahap. Tetap semangat membangun kebiasaan baik pada semester berikutnya.`,
            `Dalam keseharian di kelas, Ananda ${nama} memperlihatkan hal positif dalam ${positiveAttitudeClause}. Pendampingan bertahap masih diperlukan pada aspek ${guidanceAttitudeClause}, disertai latihan beberapa materi pembelajaran. Semoga Ananda semakin siap dan percaya diri pada semester mendatang.`,
          ]);
        }
        return pickVariant(seed, [
          `Ananda ${nama} menyelesaikan seluruh tugas dan asesmen dengan tertib, disertai perkembangan baik dalam ${positiveAttitudeClause}. Ke depannya, Ananda perlu bimbingan bertahap dalam hal ${guidanceAttitudeClause}. Pertahankan kesiapan belajar tersebut untuk perkembangan yang lebih utuh pada semester berikutnya.`,
          `Ketertiban Ananda ${nama} menuntaskan tugas dan asesmen patut diapresiasi, didukung hal baik dalam ${positiveAttitudeClause} di kelas. Ananda masih perlu dibimbing secara halus dalam ${guidanceAttitudeClause}. Terus bersemangat menumbuhkan karakter baik pada semester mendatang.`,
        ]);
      }

      return pickVariant(seed, [
        `Ananda ${nama} telah mengikuti kegiatan pembelajaran di kelas selama semester ini sebagai bagian dari proses perkembangannya. Melalui pendampingan guru dan orang tua secara bertahap, Ananda perlu terus dilatih dalam ${guidanceAttitudeClause} agar kesiapan belajarnya semakin mantap pada semester berikutnya.`,
      ]);
    }

    // Seluruh sikap yang diamati positif, namun masih ada penguatan belajar/tugas/asesmen
    if (taskSubjectCount === 0 && examSubjectCount > 0) {
      return pickVariant(seed, [
        `Di kelas, Ananda ${nama} menunjukkan perkembangan baik dalam ${positiveAttitudeClause}, serta telah mengikuti asesmen pembelajaran. Untuk menguatkan pemahamannya, Ananda perlu membiasakan diri menyelesaikan tugas mandiri secara teratur. Semoga sikap positif tersebut terus terjaga pada semester berikutnya.`,
      ]);
    }

    if (completeSubjectCount < ctx.jumlahMapelAktif) {
      return pickVariant(seed, [
        `Ananda ${nama} menunjukkan perkembangan baik dalam ${positiveAttitudeClause} di kelas, sekaligus terlibat dalam sebagian kegiatan belajar. Ananda perlu didampingi untuk melengkapi tugas dan asesmen yang tersisa agar perkembangannya semakin merata. Pertahankan karakter baik ini pada semester berikutnya.`,
      ]);
    }

    return pickVariant(seed, [
      `Ananda ${nama} memperlihatkan perkembangan baik dalam ${positiveAttitudeClause} selama mengikuti pembelajaran di kelas, serta tertib menyelesaikan kegiatan belajar. Penguatan melalui latihan bertahap pada beberapa materi masih diperlukan agar pemahamannya semakin mantap. Pertahankan karakter baik ini pada semester berikutnya.`,
      `Selama di kelas, Ananda ${nama} menunjukkan hal positif dalam ${positiveAttitudeClause}, sekaligus berusaha mengikuti tugas dan asesmen dengan baik. Dengan tambahan latihan terarah pada materi yang perlu bimbingan, perkembangannya akan semakin optimal. Tetap semangat belajar pada semester mendatang.`,
    ]);
  }

  // Tanpa aspek kekurangan -> jangan memaksakan kalimat kekurangan
  if (!needsImprovement) {
    if (hasCompletedRemedial) {
      return pickVariant(seed, [
        `Ananda ${nama} menunjukkan tanggung jawab yang baik dengan menyelesaikan seluruh tugas, asesmen, serta kegiatan penguatan belajar hingga tuntas. Ketekunan Ananda dalam memperbaiki pemahaman patut diapresiasi sebagai bekal berharga. Pertahankan semangat belajar yang konsisten ini untuk menghadapi tantangan pada semester berikutnya.`,
        `Ketekunan Ananda ${nama} terlihat dari kesungguhannya menuntaskan seluruh rangkaian tugas, asesmen, hingga kegiatan perbaikan belajar pada semester ini. Sikap pantang menyerah tersebut membantu perkembangan pemahamannya berjalan dengan baik. Terus jaga kebiasaan belajar mandiri ini agar semakin siap pada jenjang pembelajaran selanjutnya.`,
      ]);
    }

    if (hasRepeatedPractice) {
      return pickVariant(seed, [
        `Ananda ${nama} menunjukkan kemandirian belajar yang baik melalui keaktifannya berlatih pada tugas mandiri hingga menuntaskan seluruh asesmen semester ini. Kebiasaan mengulang materi secara teratur menjadi kekuatan yang mendukung kesiapannya belajar. Semoga konsistensi tersebut terus terjaga pada semester berikutnya.`,
        `Selama semester ini, Ananda ${nama} memperlihatkan kebiasaan belajar yang tekun dengan aktif berlatih melalui tugas dan menyelesaikan seluruh asesmen dengan baik. Upaya berlatih secara mandiri tersebut patut dipertahankan. Semoga Ananda terus menumbuhkan rasa ingin tahu dan kesiapan belajar pada semester mendatang.`,
      ]);
    }

    if (hasStrongWrittenAnswers) {
      return pickVariant(seed, [
        `Ananda ${nama} mengikuti seluruh kegiatan tugas dan asesmen dengan tertib serta mampu menuangkan pemahaman secara tertulis dengan jelas. Konsistensi dalam menyelesaikan tanggung jawab belajar menjadi modal positif bagi perkembangannya. Pertahankan kebiasaan belajar yang teratur ini untuk meraih kemajuan pada semester berikutnya.`,
        `Kesungguhan Ananda ${nama} tampak dari keteraturannya menyelesaikan seluruh tugas dan asesmen serta kemampuannya menjawab soal uraian dengan runtut. Kebiasaan belajar yang baik ini menjadi dasar kuat bagi perkembangannya. Semoga Ananda terus menjaga ketekunan tersebut pada semester mendatang.`,
      ]);
    }

    return pickVariant(seed, [
      `Ananda ${nama} menunjukkan tanggung jawab dan keteraturan yang baik dalam menyelesaikan seluruh tugas serta asesmen selama satu semester ini. Kesiapan mengikuti setiap tahapan pembelajaran membantu penguasaan materinya berkembang secara optimal. Pertahankan kebiasaan belajar yang positif ini pada semester berikutnya.`,
      `Selama mengikuti pembelajaran semester ini, Ananda ${nama} konsisten menuntaskan seluruh kegiatan tugas maupun asesmen yang diberikan. Kemandirian dalam menjaga rutinitas belajar menjadi kekuatan yang patut diapresiasi. Semoga semangat belajar yang baik ini terus berlanjut pada semester mendatang.`,
      `Ananda ${nama} telah mengikuti rangkaian pembelajaran semester ini dengan penuh kesungguhan dan menyelesaikan seluruh tugas serta asesmen dengan baik. Keteraturan dalam menjalani aktivitas belajar turut mendukung pemahamannya secara menyeluruh. Terus pelihara semangat dan kemandirian belajar pada semester berikutnya.`,
    ]);
  }

  // Ada aspek yang perlu ditingkatkan berdasarkan data nyata -> dahulukan apresiasi, sampaikan halus, lalu motivasi
  if (taskSubjectCount === 0 && examSubjectCount > 0) {
    return pickVariant(seed, [
      `Ananda ${nama} telah berpartisipasi dalam kegiatan asesmen semester ini dengan baik sebagai bentuk kesiapannya mengikuti evaluasi belajar. Ke depannya, Ananda perlu lebih membiasakan diri menyelesaikan tugas-tugas mandiri secara teratur agar pemahaman belajarnya semakin terlatih. Tetap semangat membangun rutinitas belajar yang seimbang pada semester berikutnya.`,
      `Kesediaan Ananda ${nama} mengikuti asesmen pembelajaran pada semester ini merupakan langkah positif yang patut diapresiasi. Untuk mendukung perkembangan belajarnya, Ananda diharapkan lebih rutin mengerjakan tugas latihan yang tersedia sebagai penguatan materi. Semoga kebiasaan belajar yang lebih terstruktur dapat terbangun pada semester mendatang.`,
    ]);
  }

  if (examSubjectCount === 0 && taskSubjectCount > 0) {
    return pickVariant(seed, [
      `Ananda ${nama} menunjukkan kemandirian dan tanggung jawab dengan mengerjakan tugas-tugas pembelajaran selama semester ini. Agar perkembangan belajarnya terekam lebih utuh, Ananda perlu didampingi untuk turut menyelesaikan kegiatan asesmen yang dijadwalkan. Terus jaga semangat berlatih demi kesiapan belajar yang lebih baik pada semester berikutnya.`,
      `Kesungguhan Ananda ${nama} dalam menyelesaikan tugas latihan mandiri pada semester ini patut dihargai. Pendampingan bertahap diperlukan agar Ananda juga dapat mengikuti seluruh kegiatan asesmen sesuai jadwal. Semoga kebiasaan belajar yang tekun ini terus berkembang pada semester mendatang.`,
    ]);
  }

  if (completeSubjectCount < ctx.jumlahMapelAktif) {
    return pickVariant(seed, [
      `Ananda ${nama} telah menunjukkan keterlibatan yang positif dalam menyelesaikan sebagian tugas dan asesmen pada semester ini. Ananda masih perlu membiasakan ketekunan dalam melengkapi seluruh rangkaian kegiatan belajar agar penguasaan materinya semakin merata. Semoga Ananda semakin siap dan teratur mengikuti pembelajaran pada semester mendatang.`,
      `Selama semester ini, Ananda ${nama} memperlihatkan usaha yang baik pada aktivitas tugas dan asesmen yang telah diikutinya. Perhatian untuk menyelesaikan seluruh kegiatan belajar secara lengkap masih perlu terus ditingkatkan dengan bimbingan bertahap. Tetap bersemangat menumbuhkan kemandirian belajar untuk perkembangan yang lebih baik ke depan.`,
    ]);
  }

  if (hasPendingRemedial) {
    return pickVariant(seed, [
      `Ananda ${nama} telah mengikuti rangkaian tugas dan asesmen semester ini dengan kesediaan belajar yang patut dihargai. Pendampingan serta latihan terarah masih diperlukan pada beberapa materi yang belum tuntas melalui kegiatan penguatan. Semoga Ananda terus bersemangat melatih pemahaman demi kemajuan di semester berikutnya.`,
      `Selama semester ini, Ananda ${nama} berupaya mengikuti kegiatan tugas dan asesmen sebagai bagian dari proses belajarnya. Ananda masih membutuhkan bimbingan bertahap serta latihan tambahan pada sejumlah materi agar penguasaannya semakin kuat. Tetap percaya diri dan tekun berlatih untuk hasil yang lebih baik di semester mendatang.`,
    ]);
  }

  if (isTaskStrongerThanExam || hasRepeatedPractice) {
    return pickVariant(seed, [
      `Ananda ${nama} menunjukkan ketekunan yang baik saat mengerjakan tugas-tugas latihan mandiri selama semester ini. Untuk hasil yang lebih optimal, Ananda perlu meningkatkan ketelitian serta pengulangan materi menjelang asesmen pada beberapa bagian yang masih memerlukan bimbingan. Terus pertahankan semangat berlatih demi kemajuan pada semester berikutnya.`,
      `Kemandirian Ananda ${nama} tampak menonjol melalui kesungguhannya dalam menyelesaikan tugas pembelajaran secara rutin. Penguatan pemahaman dan latihan soal secara bertahap masih diperlukan pada beberapa materi agar Ananda lebih siap saat asesmen. Semoga kebiasaan tekun ini mengantarkan perkembangan yang lebih baik di semester mendatang.`,
    ]);
  }

  if (hasCompletedRemedial) {
    return pickVariant(seed, [
      `Ananda ${nama} memperlihatkan kemauan belajar yang positif dengan menyelesaikan tugas, asesmen, serta mengikuti kegiatan perbaikan belajar semester ini. Beberapa materi masih memerlukan latihan berulang secara bertahap agar pemahaman Ananda semakin mantap. Pertahankan daya juang tersebut untuk terus berkembang pada semester berikutnya.`,
      `Ketekunan Ananda ${nama} dalam menuntaskan tugas, asesmen, dan kegiatan perbaikan belajar patut diapresiasi. Masih terdapat beberapa bagian materi yang perlu dilatih secara berkelanjutan dengan bimbingan bertahap. Semoga semangat belajar Ananda terus bertumbuh pada semester mendatang.`,
    ]);
  }

  return pickVariant(seed, [
    `Ananda ${nama} menunjukkan tanggung jawab yang baik dalam menuntaskan seluruh tugas dan asesmen selama semester ini. Beberapa bagian materi masih memerlukan penguatan dan latihan secara perlahan agar pemahaman Ananda semakin menyeluruh. Pertahankan keteraturan belajar ini untuk meraih perkembangan yang lebih baik pada semester berikutnya.`,
    `Keteraturan Ananda ${nama} dalam menyelesaikan seluruh aktivitas tugas dan asesmen patut diapresiasi pada semester ini. Dengan tambahan latihan terarah pada materi yang masih perlu bimbingan, pemahaman belajar Ananda akan semakin berkembang. Terus jaga semangat dan kemandirian belajar pada semester mendatang.`,
    `Selama satu semester ini, Ananda ${nama} telah mengikuti kegiatan tugas dan asesmen dengan cukup tertib serta bertanggung jawab. Pengulangan materi secara bertahap pada bagian yang masih memerlukan pendampingan akan sangat membantu menguatkan pemahamannya. Semoga Ananda semakin siap dan percaya diri pada semester berikutnya.`,
  ]);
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
      penilaianSikap: student.penilaianSikap || {},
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

  // Susun Catatan Wali Kelas e-Rapor SD per siswa (objektif, individual, non-komparatif, siap salin)
  for (const row of rawRows) {
    const targetStudent =
      relevantStudents.find((s) => s.id === row.studentId) ||
      ({
        id: row.studentId,
        nama: row.namaSiswa,
        kelas: row.kelas,
        noAbsen: row.noAbsen,
      } as StudentRecord);

    const stuNormName = targetStudent.nama.trim().toLowerCase();
    const stuSubmissions = submissions.filter(
      (s) =>
        s.studentId === targetStudent.id ||
        (s.namaSiswa.trim().toLowerCase() === stuNormName &&
          isSameClass(s.kelas, row.kelas))
    );
    const stuTaskSubmissions = taskSubmissions.filter(
      (t) =>
        t.studentId === targetStudent.id ||
        (t.namaSiswa.trim().toLowerCase() === stuNormName &&
          isSameClass(t.kelas, row.kelas))
    );

    row.catatanUmumERapor = generateWaliKelasERaporNote({
      student: targetStudent,
      subjectValues: row.subjectValues,
      jumlahMapelAktif: row.jumlahMapelAktif,
      jumlahMapelDinilai: row.jumlahMapelDinilai,
      totalTpTercapai: row.totalTpTercapai,
      totalTpBelumTercapai: row.totalTpBelumTercapai,
      studentSubmissions: stuSubmissions,
      studentTaskSubmissions: stuTaskSubmissions,
    });
  }

  rawRows.sort(
    (a, b) =>
      a.kelas.localeCompare(b.kelas) ||
      (a.peringkat ?? 9999) - (b.peringkat ?? 9999) ||
      a.noAbsen - b.noAbsen
  );

  return { subjectColumns, rows: rawRows };
}

