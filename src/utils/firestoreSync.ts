import { onValue, ref, remove, set, update } from "firebase/database";
import {
  AppDataState,
  AppSettings,
  Question,
  QuestionScoreDetail,
  StudentRecord,
  StudentSubmission,
  SubjectConfig,
  TPAnalysisItem,
  TaskSubmission,
  TipeSoal,
  ViolationLog,
} from "../types/cbt";
import { normalizeKelas } from "./classAccess";
import { sanitizeSubjectList } from "./subjectThemes";
import {
  getFirebaseRuntime,
  handleRealtimeDbError,
  OperationType,
  withTimeout,
} from "./firebaseClient";
import { sha256Hex } from "./hash";
import { sanitizeQuestionPackageRules } from "./questionPackage";

const PENDING_SYNC_KEY = "cbt_emerald_v3_pending_rtdb_sync";

type SyncRole = "admin" | "guru" | "system";

interface PendingSyncItem {
  kind:
    | "create_submission"
    | "update_submission_review"
    | "update_submission_sheets"
    | "create_task_submission";
  submission?: StudentSubmission;
  taskSubmission?: TaskSubmission;
  examToken?: string;
  reviewerRole?: "guru" | "admin";
  submissionId?: string;
  sheetsSyncStatus?: "pending" | "sent" | "failed";
  sheetsSyncMessage?: string;
  sheetsSyncedAt?: string;
  queuedAt: number;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 128);
  return cleaned || `doc-${Date.now()}`;
}

export function makeBankDocId(mataPelajaran: string, kelas?: string): string {
  const normKelas = normalizeKelas(kelas || "Kelas V");
  const slug = `bank-${normKelas}-${mataPelajaran}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return slug || `bank-${Date.now()}`;
}

function toArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (val && typeof val === "object") {
    return Object.values(val as Record<string, T>);
  }
  return [];
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function buildViolationSummary(sub: StudentSubmission): string {
  const logs = toArray<ViolationLog>(sub.riwayatPelanggaran);
  const count = Math.max(0, Math.round(Number(sub.jumlahPelanggaran ?? logs.length) || 0));
  if (count === 0) return "Bersih (0 pelanggaran)";
  const details = logs
    .slice(0, 10)
    .map((l) => `#${l.pelanggaranKe} ${l.alasan}`)
    .join("; ");
  const autoNote = sub.autoSubmitPelanggaran ? " [Auto-Submit]" : "";
  return `${count} pelanggaran${autoNote}${details ? `: ${details}` : ""}`.slice(0, 2000);
}

function buildTpSummaries(analisisTP: TPAnalysisItem[]) {
  const safeList = toArray<TPAnalysisItem>(analisisTP).slice(0, 60);
  const tpTercapai = safeList
    .filter((tp) => tp.tercapai)
    .map((tp) => `${tp.kodeTP} - ${tp.deskripsiTP} (${tp.persentase}%)`.slice(0, 240));
  const tpBelumTercapai = safeList
    .filter((tp) => !tp.tercapai)
    .map((tp) => `${tp.kodeTP} - ${tp.deskripsiTP} (${tp.persentase}%)`.slice(0, 240));
  return { tpTercapai, tpBelumTercapai };
}

function buildEssaySummary(detailJawaban: QuestionScoreDetail[]) {
  return detailJawaban
    .filter((d) => d.tipeSoal === TipeSoal.URAIAN)
    .map((d) => ({
      questionId: d.questionId,
      kodeTP: d.kodeTP,
      jawaban: Array.isArray(d.jawabanSiswa) ? d.jawabanSiswa.join(", ") : String(d.jawabanSiswa || ""),
      skorDiperoleh: Number(d.skorDiperoleh) || 0,
      bobotMaksimal: Number(d.bobotMaksimal) || 0,
      dinilaiOleh: d.dinilaiOleh || "menunggu",
      catatanGuru: d.catatanGuru || "",
    }));
}

function buildHasilUjianPayload(sub: StudentSubmission, examToken?: string) {
  const docId = sanitizeDocId(sub.id);
  const analisisTP = stripUndefined(toArray<TPAnalysisItem>(sub.analisisTP).slice(0, 60));
  const { tpTercapai, tpBelumTercapai } = buildTpSummaries(analisisTP);
  const riwayatPelanggaran = stripUndefined(
    toArray<ViolationLog>(sub.riwayatPelanggaran).slice(0, 50)
  );
  const detailJawaban = stripUndefined(
    toArray<QuestionScoreDetail>(sub.detailJawaban).slice(0, 150)
  );
  const jawabanUraian = stripUndefined(buildEssaySummary(detailJawaban));
  const cleanToken = String(examToken || sub.examToken || "CBT")
    .trim()
    .slice(0, 32);
  const nowMs = Date.now();

  const payload: Record<string, unknown> = {
    id: docId,
    studentId: String(sub.studentId || "stu-unknown").slice(0, 128),
    namaSiswa: String(sub.namaSiswa || "Siswa").slice(0, 120),
    kelas: normalizeKelas(sub.kelas || "Kelas V").slice(0, 40),
    noAbsen: Math.max(1, Math.min(999, Math.round(Number(sub.noAbsen) || 1))),
    mataPelajaran: String(sub.mataPelajaran || "Umum").slice(0, 120),
    jenisAsesmen: sub.jenisAsesmen === "remidial" ? "remidial" : "utama",
    waktuMulai: String(sub.waktuMulai || new Date().toISOString()).slice(0, 40),
    waktuSelesai: String(sub.waktuSelesai || new Date().toISOString()).slice(0, 40),
    durasiDetik: Math.max(0, Math.min(86400, Number(sub.durasiDetik) || 0)),
    skorAkhir: Math.max(0, Math.min(100, Number(sub.skorAkhir) || 0)),
    skorAsli: Math.max(
      0,
      Math.min(100, Number(sub.skorAsli ?? sub.skorAkhir) || 0)
    ),
    nilaiFinal: Math.max(
      0,
      Math.min(
        100,
        Number(
          sub.nilaiFinal ??
            (sub.jenisAsesmen === "remidial" ? sub.kktp : sub.skorAkhir)
        ) || 0
      )
    ),
    totalPoinDiperoleh: Math.max(0, Math.min(10000, Number(sub.totalPoinDiperoleh) || 0)),
    totalPoinMaksimal: Math.max(0, Math.min(10000, Number(sub.totalPoinMaksimal) || 0)),
    kktp: Math.max(0, Math.min(100, Number(sub.kktp) || 75)),
    tuntas: Boolean(sub.tuntas),
    statusRemidial:
      sub.statusRemidial === "sudah_remidial" ||
      sub.statusRemidial === "perlu_remidial" ||
      sub.statusRemidial === "tuntas"
        ? sub.statusRemidial
        : sub.jenisAsesmen === "remidial"
        ? "sudah_remidial"
        : sub.tuntas
        ? "tuntas"
        : "perlu_remidial",
    perluTinjauanGuru: Boolean(sub.perluTinjauanGuru),
    sudahDitinjauGuru: Boolean(sub.sudahDitinjauGuru),
    attemptNumber: Math.max(1, Math.min(20, Math.round(Number(sub.attemptNumber) || 1))),
    jumlahPelanggaran: Math.max(
      0,
      Math.min(50, Math.round(Number(sub.jumlahPelanggaran ?? riwayatPelanggaran.length) || 0))
    ),
    riwayatPelanggaran,
    catatanPelanggaran: buildViolationSummary(sub),
    autoSubmitPelanggaran: Boolean(sub.autoSubmitPelanggaran),
    detailJawaban,
    jawabanUraian,
    analisisTP,
    tpTercapai,
    tpBelumTercapai,
    examToken: cleanToken.length >= 2 ? cleanToken : "CBT",
    createdAt: nowMs,
    updatedAt: nowMs,
  };

  if (
    sub.sheetsSyncStatus === "pending" ||
    sub.sheetsSyncStatus === "sent" ||
    sub.sheetsSyncStatus === "failed"
  ) {
    payload.sheetsSyncStatus = sub.sheetsSyncStatus;
  }
  if (sub.sheetsSyncMessage) {
    payload.sheetsSyncMessage = String(sub.sheetsSyncMessage).slice(0, 500);
  }
  if (sub.sheetsSyncedAt) {
    payload.sheetsSyncedAt = String(sub.sheetsSyncedAt).slice(0, 40);
  }
  if (sub.reviewerRole === "guru" || sub.reviewerRole === "admin") {
    payload.reviewerRole = sub.reviewerRole;
  }

  return { docId, payload };
}

function buildHasilTugasPayload(task: TaskSubmission) {
  const docId = sanitizeDocId(task.id);
  const analisisTP = stripUndefined(toArray<TPAnalysisItem>(task.analisisTP).slice(0, 60));
  const detailJawaban = stripUndefined(
    toArray<QuestionScoreDetail>(task.detailJawaban).slice(0, 150)
  );
  const nowMs = Date.now();
  return {
    docId,
    payload: {
      id: docId,
      studentId: String(task.studentId || "stu-unknown").slice(0, 128),
      namaSiswa: String(task.namaSiswa || "Siswa").slice(0, 120),
      kelas: normalizeKelas(task.kelas || "Kelas V").slice(0, 40),
      noAbsen: Math.max(1, Math.min(999, Math.round(Number(task.noAbsen) || 1))),
      mataPelajaran: String(task.mataPelajaran || "Umum").slice(0, 120),
      waktuSelesai: String(task.waktuSelesai || new Date().toISOString()).slice(0, 40),
      skorAkhir: Math.max(0, Math.min(100, Number(task.skorAkhir) || 0)),
      totalPoinDiperoleh: Math.max(0, Math.min(100, Number(task.totalPoinDiperoleh) || 0)),
      totalPoinMaksimal: Math.max(1, Math.min(100, Number(task.totalPoinMaksimal) || 100)),
      kktp: Math.max(0, Math.min(100, Number(task.kktp) || 75)),
      attemptNumber: Math.max(1, Math.min(50, Math.round(Number(task.attemptNumber) || 1))),
      detailJawaban,
      analisisTP,
      createdAt: nowMs,
      updatedAt: nowMs,
    },
  };
}

function buildSanitizedSettingsPayload(settings: AppSettings): Record<string, unknown> {
  const adminHash = settings.passwordAdmin
    ? sha256Hex(settings.passwordAdmin)
    : settings.passwordAdminHash || sha256Hex("admin123");
  const guruHash = settings.passwordGuru
    ? sha256Hex(settings.passwordGuru)
    : settings.passwordGuruHash || sha256Hex("guru123");

  const safeLogo = String(settings.logoUrl || "");
  const payload: Record<string, unknown> = {
    judulAplikasi: String(settings.judulAplikasi || "Asesmen Sumatif Akhir Semester Ganjil").slice(
      0,
      200
    ),
    ukuranFontJudul: Math.max(16, Math.min(64, Number(settings.ukuranFontJudul) || 28)),
    namaSekolah: String(settings.namaSekolah || "Sekolah Dasar").slice(0, 200),
    tahunAjaran: String(settings.tahunAjaran || "TA 2026/2027").slice(0, 120),
    logoUrl: safeLogo.length <= 450000 ? safeLogo : "",
    tampilkanNilaiKeSiswa: Boolean(settings.tampilkanNilaiKeSiswa),
    googleSheetsAutoSend: settings.googleSheetsAutoSend !== false,
    aksesMenuRemidial: Boolean(settings.aksesMenuRemidial),
    aksesMenuTugas: Boolean(settings.aksesMenuTugas),
    passwordAdminHash: adminHash.slice(0, 128),
    passwordGuruHash: guruHash.slice(0, 128),
  };

  const optionalStrings: Array<[keyof AppSettings, number]> = [
    ["googleSheetsWebhookUrl", 500],
    ["subjudulLogin", 200],
    ["deskripsiLogin", 600],
    ["judulKartuLogin", 200],
    ["subjudulKartuLogin", 300],
    ["teksFooterLogin", 250],
    ["labelPortalSiswa", 160],
    ["deskripsiPortalSiswa", 600],
    ["judulDaftarUjian", 200],
    ["judulRiwayatHasil", 200],
    ["labelLatihanMandiri", 160],
    ["judulLatihanMandiri", 200],
    ["deskripsiLatihanMandiri", 600],
    ["labelLaporanHasil", 160],
    ["deskripsiPanelAdmin", 600],
  ];

  for (const [key, maxLen] of optionalStrings) {
    const val = settings[key];
    if (typeof val === "string") {
      payload[key] = val.slice(0, maxLen);
    }
  }

  const cleanPackageRules = sanitizeQuestionPackageRules(settings.pengaturanPaketSoal);
  if (cleanPackageRules) {
    payload.pengaturanPaketSoal = stripUndefined(cleanPackageRules);
  }

  return payload;
}

function normalizeQuestionFromRtdb(raw: Partial<Question>, fallbackKelas: string): Question {
  const tipe = (raw.tipeSoal || TipeSoal.PG) as TipeSoal;
  const opsi = toArray<string>(raw.opsiJawaban);
  let kunci: string | string[] = "";
  if (tipe === TipeSoal.PG_KOMPLEKS) {
    kunci = toArray<string>(raw.kunciJawaban);
  } else if (Array.isArray(raw.kunciJawaban)) {
    kunci = raw.kunciJawaban.join(", ");
  } else {
    kunci = String(raw.kunciJawaban ?? "");
  }

  return {
    id: String(raw.id || `q-${Date.now()}`),
    mataPelajaran: String(raw.mataPelajaran || ""),
    kelas: normalizeKelas(raw.kelas || fallbackKelas),
    tipeSoal: tipe,
    kodeTP: String(raw.kodeTP || "TP.1"),
    deskripsiTP: String(raw.deskripsiTP || ""),
    tingkatKesulitan: raw.tingkatKesulitan,
    pertanyaan: String(raw.pertanyaan || ""),
    ...(typeof raw.gambarUrl === "string" && raw.gambarUrl.trim()
      ? { gambarUrl: raw.gambarUrl.trim() }
      : {}),
    ...(typeof raw.gambarAlt === "string" && raw.gambarAlt.trim()
      ? { gambarAlt: raw.gambarAlt.trim() }
      : {}),
    opsiJawaban: opsi,
    kunciJawaban: kunci,
    rubrik: String(raw.rubrik || ""),
    bobotSkor: Number(raw.bobotSkor) || 1,
  };
}

function normalizeSubmissionFromRtdb(rawKey: string, d: Record<string, unknown>): StudentSubmission {
  const detailJawaban: QuestionScoreDetail[] = toArray<Record<string, unknown>>(d.detailJawaban).map((item) => {
    const tipe = (item.tipeSoal || TipeSoal.PG) as TipeSoal;
    const rawAns = item.jawabanSiswa;
    const jawabanSiswa: string | string[] =
      tipe === TipeSoal.PG_KOMPLEKS
        ? toArray<string>(rawAns)
        : Array.isArray(rawAns)
        ? rawAns.join(", ")
        : String(rawAns ?? "");

    const dinilaiOleh: QuestionScoreDetail["dinilaiOleh"] =
      item.dinilaiOleh === "sistem" ||
      item.dinilaiOleh === "ai" ||
      item.dinilaiOleh === "guru" ||
      item.dinilaiOleh === "menunggu"
        ? item.dinilaiOleh
        : "sistem";

    const statusKualitas: QuestionScoreDetail["statusKualitas"] =
      item.statusKualitas === "Sangat Baik" ||
      item.statusKualitas === "Baik" ||
      item.statusKualitas === "Cukup" ||
      item.statusKualitas === "Perlu Perbaikan"
        ? item.statusKualitas
        : undefined;

    return {
      questionId: String(item.questionId || ""),
      tipeSoal: tipe,
      kodeTP: String(item.kodeTP || ""),
      deskripsiTP: String(item.deskripsiTP || ""),
      jawabanSiswa,
      skorDiperoleh: Number(item.skorDiperoleh) || 0,
      bobotMaksimal: Number(item.bobotMaksimal) || 0,
      benar: Boolean(item.benar),
      dinilaiOleh,
      catatanAI: typeof item.catatanAI === "string" ? item.catatanAI : undefined,
      catatanGuru: typeof item.catatanGuru === "string" ? item.catatanGuru : undefined,
      statusKualitas,
    };
  });

  const analisisTP = toArray<Record<string, unknown>>(d.analisisTP).map((tp) => ({
    kodeTP: String(tp.kodeTP || ""),
    deskripsiTP: String(tp.deskripsiTP || ""),
    skorDiperoleh: Number(tp.skorDiperoleh) || 0,
    bobotMaksimal: Number(tp.bobotMaksimal) || 0,
    persentase: Number(tp.persentase) || 0,
    tercapai: Boolean(tp.tercapai),
  }));

  const riwayatPelanggaran = toArray<Record<string, unknown>>(d.riwayatPelanggaran).map((v, i) => ({
    pelanggaranKe: Number(v.pelanggaranKe) || i + 1,
    waktu: String(v.waktu || ""),
    alasan: String(v.alasan || ""),
  }));

  return {
    id: String(d.id || rawKey),
    studentId: String(d.studentId || ""),
    namaSiswa: String(d.namaSiswa || ""),
    kelas: normalizeKelas(String(d.kelas || "Kelas V")),
    noAbsen: Number(d.noAbsen) || 1,
    mataPelajaran: String(d.mataPelajaran || ""),
    jenisAsesmen: d.jenisAsesmen === "remidial" ? "remidial" : "utama",
    waktuMulai: String(d.waktuMulai || ""),
    waktuSelesai: String(d.waktuSelesai || ""),
    durasiDetik: Number(d.durasiDetik) || 0,
    skorAkhir: Number(d.skorAkhir) || 0,
    skorAsli:
      typeof d.skorAsli === "number" ? Number(d.skorAsli) : Number(d.skorAkhir) || 0,
    nilaiFinal:
      typeof d.nilaiFinal === "number"
        ? Number(d.nilaiFinal)
        : d.jenisAsesmen === "remidial"
        ? Number(d.kktp) || 75
        : Number(d.skorAkhir) || 0,
    totalPoinDiperoleh: Number(d.totalPoinDiperoleh) || 0,
    totalPoinMaksimal: Number(d.totalPoinMaksimal) || 0,
    kktp: Number(d.kktp) || 75,
    tuntas: Boolean(d.tuntas),
    statusRemidial:
      d.statusRemidial === "sudah_remidial" ||
      d.statusRemidial === "perlu_remidial" ||
      d.statusRemidial === "tuntas"
        ? d.statusRemidial
        : d.jenisAsesmen === "remidial"
        ? "sudah_remidial"
        : d.tuntas
        ? "tuntas"
        : "perlu_remidial",
    perluTinjauanGuru: Boolean(d.perluTinjauanGuru),
    sudahDitinjauGuru: Boolean(d.sudahDitinjauGuru),
    attemptNumber: Number(d.attemptNumber) || 1,
    jumlahPelanggaran: Number(d.jumlahPelanggaran ?? riwayatPelanggaran.length) || 0,
    riwayatPelanggaran,
    autoSubmitPelanggaran: Boolean(d.autoSubmitPelanggaran),
    examToken: typeof d.examToken === "string" ? d.examToken : undefined,
    reviewerRole:
      d.reviewerRole === "guru" || d.reviewerRole === "admin" ? d.reviewerRole : undefined,
    sheetsSyncStatus:
      d.sheetsSyncStatus === "pending" ||
      d.sheetsSyncStatus === "sent" ||
      d.sheetsSyncStatus === "failed"
        ? d.sheetsSyncStatus
        : undefined,
    sheetsSyncMessage:
      typeof d.sheetsSyncMessage === "string" ? d.sheetsSyncMessage : undefined,
    sheetsSyncedAt: typeof d.sheetsSyncedAt === "string" ? d.sheetsSyncedAt : undefined,
    detailJawaban,
    analisisTP,
    firebaseSyncStatus: "synced",
  };
}

function normalizeTaskSubmissionFromRtdb(
  rawKey: string,
  d: Record<string, unknown>
): TaskSubmission {
  const detailJawaban: QuestionScoreDetail[] = toArray<Record<string, unknown>>(
    d.detailJawaban
  ).map((item) => {
    const tipe = (item.tipeSoal || TipeSoal.PG) as TipeSoal;
    const rawAns = item.jawabanSiswa;
    const jawabanSiswa: string | string[] =
      tipe === TipeSoal.PG_KOMPLEKS
        ? toArray<string>(rawAns)
        : Array.isArray(rawAns)
        ? rawAns.join(", ")
        : String(rawAns ?? "");

    const dinilaiOleh: QuestionScoreDetail["dinilaiOleh"] =
      item.dinilaiOleh === "sistem" ||
      item.dinilaiOleh === "ai" ||
      item.dinilaiOleh === "guru" ||
      item.dinilaiOleh === "menunggu"
        ? item.dinilaiOleh
        : "sistem";

    return {
      questionId: String(item.questionId || ""),
      tipeSoal: tipe,
      kodeTP: String(item.kodeTP || ""),
      deskripsiTP: String(item.deskripsiTP || ""),
      jawabanSiswa,
      skorDiperoleh: Number(item.skorDiperoleh) || 0,
      bobotMaksimal: Number(item.bobotMaksimal) || 0,
      benar: Boolean(item.benar),
      dinilaiOleh,
      catatanAI: typeof item.catatanAI === "string" ? item.catatanAI : undefined,
      catatanGuru: typeof item.catatanGuru === "string" ? item.catatanGuru : undefined,
    };
  });

  const analisisTP = toArray<Record<string, unknown>>(d.analisisTP).map((tp) => ({
    kodeTP: String(tp.kodeTP || ""),
    deskripsiTP: String(tp.deskripsiTP || ""),
    skorDiperoleh: Number(tp.skorDiperoleh) || 0,
    bobotMaksimal: Number(tp.bobotMaksimal) || 0,
    persentase: Number(tp.persentase) || 0,
    tercapai: Boolean(tp.tercapai),
  }));

  return {
    id: String(d.id || rawKey),
    studentId: String(d.studentId || ""),
    namaSiswa: String(d.namaSiswa || ""),
    kelas: normalizeKelas(String(d.kelas || "Kelas V")),
    noAbsen: Number(d.noAbsen) || 1,
    mataPelajaran: String(d.mataPelajaran || ""),
    waktuSelesai: String(d.waktuSelesai || ""),
    skorAkhir: Number(d.skorAkhir) || 0,
    totalPoinDiperoleh: Number(d.totalPoinDiperoleh) || 0,
    totalPoinMaksimal: Number(d.totalPoinMaksimal) || 100,
    kktp: Number(d.kktp) || 75,
    attemptNumber: Number(d.attemptNumber) || 1,
    detailJawaban,
    analisisTP,
    firebaseSyncStatus: "synced",
  };
}

// Offline Queue helpers
function loadPendingQueue(): PendingSyncItem[] {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingSyncItem[]) : [];
  } catch {
    return [];
  }
}

function savePendingQueue(queue: PendingSyncItem[]): void {
  try {
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(queue.slice(-100)));
  } catch {
    // ignore storage errors
  }
}

function enqueuePendingSync(item: PendingSyncItem): void {
  const queue = loadPendingQueue();
  queue.push(item);
  savePendingQueue(queue);
}

export function getPendingSyncCount(): number {
  return loadPendingQueue().length;
}

export async function saveSubmissionToRealtimeDb(
  sub: StudentSubmission,
  examToken?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    enqueuePendingSync({
      kind: "create_submission",
      submission: sub,
      examToken,
      queuedAt: Date.now(),
    });
    return { ok: false, error: "Sinkronisasi Firebase sedang nonaktif; disimpan lokal." };
  }

  const { docId, payload } = buildHasilUjianPayload(sub, examToken);
  const path = `hasil_ujian/${docId}`;
  try {
    await withTimeout(
      set(ref(runtime.rtdb, path), payload),
      9000,
      "Koneksi ke Firebase Realtime Database timeout (perangkat offline)."
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.CREATE, path);
    enqueuePendingSync({
      kind: "create_submission",
      submission: sub,
      examToken,
      queuedAt: Date.now(),
    });
    return { ok: false, error: info.error };
  }
}

export async function saveTaskSubmissionToRealtimeDb(
  taskSub: TaskSubmission
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    enqueuePendingSync({
      kind: "create_task_submission",
      taskSubmission: taskSub,
      queuedAt: Date.now(),
    });
    return { ok: false, error: "Sinkronisasi Firebase sedang nonaktif; tersimpan lokal." };
  }

  const { docId, payload } = buildHasilTugasPayload(taskSub);
  const path = `hasil_tugas/${docId}`;
  try {
    await withTimeout(
      set(ref(runtime.rtdb, path), payload),
      9000,
      "Koneksi ke Firebase Realtime Database timeout saat menyimpan tugas."
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.CREATE, path);
    enqueuePendingSync({
      kind: "create_task_submission",
      taskSubmission: taskSub,
      queuedAt: Date.now(),
    });
    return { ok: false, error: info.error };
  }
}

export async function updateSubmissionReviewInRealtimeDb(
  sub: StudentSubmission,
  reviewerRole: "guru" | "admin"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    enqueuePendingSync({
      kind: "update_submission_review",
      submission: sub,
      reviewerRole,
      queuedAt: Date.now(),
    });
    return { ok: false, error: "Firebase nonaktif; koreksi tersimpan lokal." };
  }

  const docId = sanitizeDocId(sub.id);
  const path = `hasil_ujian/${docId}`;
  const analisisTP = stripUndefined(toArray<TPAnalysisItem>(sub.analisisTP).slice(0, 60));
  const { tpTercapai, tpBelumTercapai } = buildTpSummaries(analisisTP);
  const detailJawaban = stripUndefined(
    toArray<QuestionScoreDetail>(sub.detailJawaban).slice(0, 150)
  );
  const jawabanUraian = stripUndefined(buildEssaySummary(detailJawaban));

  const patch: Record<string, unknown> = {
    detailJawaban,
    jawabanUraian,
    analisisTP,
    tpTercapai,
    tpBelumTercapai,
    jenisAsesmen: sub.jenisAsesmen === "remidial" ? "remidial" : "utama",
    skorAkhir: Math.max(0, Math.min(100, Number(sub.skorAkhir) || 0)),
    skorAsli: Math.max(
      0,
      Math.min(100, Number(sub.skorAsli ?? sub.skorAkhir) || 0)
    ),
    nilaiFinal: Math.max(
      0,
      Math.min(
        100,
        Number(
          sub.nilaiFinal ??
            (sub.jenisAsesmen === "remidial" ? sub.kktp : sub.skorAkhir)
        ) || 0
      )
    ),
    totalPoinDiperoleh: Math.max(0, Math.min(10000, Number(sub.totalPoinDiperoleh) || 0)),
    totalPoinMaksimal: Math.max(0, Math.min(10000, Number(sub.totalPoinMaksimal) || 0)),
    tuntas: Boolean(sub.tuntas),
    statusRemidial:
      sub.statusRemidial === "sudah_remidial" ||
      sub.statusRemidial === "perlu_remidial" ||
      sub.statusRemidial === "tuntas"
        ? sub.statusRemidial
        : sub.jenisAsesmen === "remidial"
        ? "sudah_remidial"
        : sub.tuntas
        ? "tuntas"
        : "perlu_remidial",
    perluTinjauanGuru: Boolean(sub.perluTinjauanGuru),
    sudahDitinjauGuru: Boolean(sub.sudahDitinjauGuru),
    reviewerRole,
    updatedAt: Date.now(),
  };

  try {
    await withTimeout(
      update(ref(runtime.rtdb, path), patch),
      9000,
      "Koneksi ke Firebase Realtime Database timeout saat menyimpan koreksi."
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.UPDATE, path);
    enqueuePendingSync({
      kind: "update_submission_review",
      submission: sub,
      reviewerRole,
      queuedAt: Date.now(),
    });
    return { ok: false, error: info.error };
  }
}

export async function updateSubmissionSheetsStatusInRealtimeDb(
  submissionId: string,
  status: "pending" | "sent" | "failed",
  message: string,
  syncedAt: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };
  const docId = sanitizeDocId(submissionId);
  const path = `hasil_ujian/${docId}`;
  try {
    await withTimeout(
      update(ref(runtime.rtdb, path), {
        sheetsSyncStatus: status,
        sheetsSyncMessage: String(message || "").slice(0, 500),
        sheetsSyncedAt: String(syncedAt || new Date().toISOString()).slice(0, 40),
        updatedAt: Date.now(),
      }),
      8000
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.UPDATE, path);
    enqueuePendingSync({
      kind: "update_submission_sheets",
      submissionId: docId,
      sheetsSyncStatus: status,
      sheetsSyncMessage: message,
      sheetsSyncedAt: syncedAt,
      queuedAt: Date.now(),
    });
    return { ok: false, error: info.error };
  }
}

function removePendingSyncForSubmission(submissionId: string): void {
  const docId = sanitizeDocId(submissionId);
  const queue = loadPendingQueue();
  if (queue.length === 0) return;
  const filtered = queue.filter((item) => {
    if (item.submissionId && sanitizeDocId(item.submissionId) === docId) return false;
    if (item.submission && sanitizeDocId(item.submission.id) === docId) return false;
    return true;
  });
  if (filtered.length !== queue.length) {
    savePendingQueue(filtered);
  }
}

export async function deleteSubmissionInRealtimeDb(
  submissionId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  removePendingSyncForSubmission(submissionId);
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };
  const docId = sanitizeDocId(submissionId);
  const path = `hasil_ujian/${docId}`;
  try {
    await withTimeout(remove(ref(runtime.rtdb, path)), 8000);
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.DELETE, path);
    return { ok: false, error: info.error };
  }
}

export async function syncSettingsToRealtimeDb(
  settings: AppSettings,
  role: SyncRole = "admin"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };
  const path = "cbt_config/settings";
  try {
    await withTimeout(
      set(ref(runtime.rtdb, path), {
        docType: "settings",
        payload: buildSanitizedSettingsPayload(settings),
        version: 1,
        updatedByRole: role,
        updatedAt: Date.now(),
      }),
      9000
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.WRITE, path);
    return { ok: false, error: info.error };
  }
}

export async function syncSubjectsToRealtimeDb(
  subjects: SubjectConfig[],
  role: SyncRole = "admin"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };
  const path = "cbt_config/subjects";
  try {
    const cleanItems = stripUndefined(
      subjects.slice(0, 100).map((s) => ({
        ...s,
        kelas: normalizeKelas(s.kelas),
      }))
    );
    await withTimeout(
      set(ref(runtime.rtdb, path), {
        docType: "subjects",
        payload: { items: cleanItems },
        version: 1,
        updatedByRole: role,
        updatedAt: Date.now(),
      }),
      9000
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.WRITE, path);
    return { ok: false, error: info.error };
  }
}

export async function syncStudentsToRealtimeDb(
  students: StudentRecord[],
  role: SyncRole = "admin"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };
  const path = "cbt_config/students";
  try {
    const cleanItems = stripUndefined(
      students.slice(0, 1000).map((st) => ({
        ...st,
        kelas: normalizeKelas(st.kelas),
      }))
    );
    await withTimeout(
      set(ref(runtime.rtdb, path), {
        docType: "students",
        payload: { items: cleanItems },
        version: 1,
        updatedByRole: role,
        updatedAt: Date.now(),
      }),
      9000
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.WRITE, path);
    return { ok: false, error: info.error };
  }
}

export async function syncSubjectQuestionBankToRealtimeDb(
  mataPelajaran: string,
  kelas: string,
  allQuestions: Question[],
  allPracticeQuestions: Question[],
  role: SyncRole = "admin",
  allRemedialQuestions: Question[] = []
): Promise<{ ok: true } | { ok: false; error: string }> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return { ok: false, error: "Firebase nonaktif." };

  const normKelas = normalizeKelas(kelas);
  const bankId = makeBankDocId(mataPelajaran, normKelas);
  const path = `cbt_bank_soal/${bankId}`;

  const ujian = stripUndefined(
    allQuestions
      .filter((q) => q.mataPelajaran === mataPelajaran && normalizeKelas(q.kelas) === normKelas)
      .slice(0, 150)
  );
  const latihan = stripUndefined(
    allPracticeQuestions
      .filter((q) => q.mataPelajaran === mataPelajaran && normalizeKelas(q.kelas) === normKelas)
      .slice(0, 150)
  );
  const remidial = stripUndefined(
    allRemedialQuestions
      .filter((q) => q.mataPelajaran === mataPelajaran && normalizeKelas(q.kelas) === normKelas)
      .slice(0, 50)
  );

  try {
    await withTimeout(
      set(ref(runtime.rtdb, path), {
        id: bankId,
        mataPelajaran: mataPelajaran.slice(0, 120),
        kelas: normKelas.slice(0, 40),
        ujian,
        latihan,
        remidial,
        ujianCount: ujian.length,
        latihanCount: latihan.length,
        remidialCount: remidial.length,
        updatedByRole: role,
        updatedAt: Date.now(),
      }),
      9000
    );
    return { ok: true };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.WRITE, path);
    return { ok: false, error: info.error };
  }
}

export async function pushAllLocalDataToRealtimeDb(
  data: AppDataState,
  role: SyncRole = "admin",
  includeSubmissions = true
): Promise<
  { ok: true; counts: { banks: number; submissions: number } } | { ok: false; error: string }
> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    return { ok: false, error: "Firebase Realtime Database nonaktif atau URL belum valid." };
  }

  try {
    const s1 = await syncSettingsToRealtimeDb(data.settings, role);
    if (!s1.ok) return s1;
    const s2 = await syncSubjectsToRealtimeDb(data.subjects, role);
    if (!s2.ok) return s2;
    const s3 = await syncStudentsToRealtimeDb(data.students, role);
    if (!s3.ok) return s3;

    const bankKeys = new Map<string, { mataPelajaran: string; kelas: string }>();
    for (const subj of data.subjects) {
      const kls = normalizeKelas(subj.kelas);
      const id = makeBankDocId(subj.nama, kls);
      bankKeys.set(id, { mataPelajaran: subj.nama, kelas: kls });
    }
    for (const q of [...data.questions, ...data.practiceQuestions, ...(data.remedialQuestions || [])]) {
      const kls = normalizeKelas(q.kelas);
      const id = makeBankDocId(q.mataPelajaran, kls);
      if (!bankKeys.has(id)) {
        bankKeys.set(id, { mataPelajaran: q.mataPelajaran, kelas: kls });
      }
    }

    const banksPayload: Record<string, unknown> = {};
    let bankCount = 0;
    for (const [bankId, meta] of bankKeys.entries()) {
      const ujian = stripUndefined(
        data.questions
          .filter(
            (q) =>
              q.mataPelajaran === meta.mataPelajaran && normalizeKelas(q.kelas) === meta.kelas
          )
          .slice(0, 150)
      );
      const latihan = stripUndefined(
        data.practiceQuestions
          .filter(
            (q) =>
              q.mataPelajaran === meta.mataPelajaran && normalizeKelas(q.kelas) === meta.kelas
          )
          .slice(0, 150)
      );
      const remidial = stripUndefined(
        (data.remedialQuestions || [])
          .filter(
            (q) =>
              q.mataPelajaran === meta.mataPelajaran && normalizeKelas(q.kelas) === meta.kelas
          )
          .slice(0, 50)
      );
      banksPayload[bankId] = {
        id: bankId,
        mataPelajaran: meta.mataPelajaran.slice(0, 120),
        kelas: meta.kelas.slice(0, 40),
        ujian,
        latihan,
        remidial,
        ujianCount: ujian.length,
        latihanCount: latihan.length,
        remidialCount: remidial.length,
        updatedByRole: role,
        updatedAt: Date.now(),
      };
      bankCount += 1;
    }

    await withTimeout(set(ref(runtime.rtdb, "cbt_bank_soal"), banksPayload), 12000);

    let subCount = 0;
    if (includeSubmissions && data.submissions.length > 0) {
      for (const sub of data.submissions) {
        const res = await saveSubmissionToRealtimeDb(sub, sub.examToken || "CBT");
        if (res.ok) subCount += 1;
      }
    }

    return { ok: true, counts: { banks: bankCount, submissions: subCount } };
  } catch (error) {
    const info = handleRealtimeDbError(error, OperationType.WRITE, "cbt_bank_soal");
    return { ok: false, error: info.error };
  }
}

export async function flushPendingSyncQueue(): Promise<number> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return 0;

  const queue = loadPendingQueue();
  if (queue.length === 0) return 0;

  const remaining: PendingSyncItem[] = [];
  let flushed = 0;

  for (const item of queue) {
    let ok = false;
    if (item.kind === "create_submission" && item.submission) {
      const { docId, payload } = buildHasilUjianPayload(item.submission, item.examToken);
      try {
        await withTimeout(set(ref(runtime.rtdb, `hasil_ujian/${docId}`), payload), 8000);
        ok = true;
      } catch (err) {
        handleRealtimeDbError(err, OperationType.CREATE, `hasil_ujian/${docId}`);
      }
    } else if (item.kind === "update_submission_review" && item.submission) {
      const res = await updateSubmissionReviewInRealtimeDb(
        item.submission,
        item.reviewerRole || "guru"
      );
      ok = res.ok;
    } else if (
      item.kind === "update_submission_sheets" &&
      item.submissionId &&
      item.sheetsSyncStatus
    ) {
      try {
        await withTimeout(
          update(ref(runtime.rtdb, `hasil_ujian/${item.submissionId}`), {
            sheetsSyncStatus: item.sheetsSyncStatus,
            sheetsSyncMessage: String(item.sheetsSyncMessage || "").slice(0, 500),
            sheetsSyncedAt: String(item.sheetsSyncedAt || new Date().toISOString()).slice(0, 40),
            updatedAt: Date.now(),
          }),
          8000
        );
        ok = true;
      } catch (err) {
        handleRealtimeDbError(err, OperationType.UPDATE, `hasil_ujian/${item.submissionId}`);
      }
    } else if (item.kind === "create_task_submission" && item.taskSubmission) {
      const { docId, payload } = buildHasilTugasPayload(item.taskSubmission);
      try {
        await withTimeout(set(ref(runtime.rtdb, `hasil_tugas/${docId}`), payload), 8000);
        ok = true;
      } catch (err) {
        handleRealtimeDbError(err, OperationType.CREATE, `hasil_tugas/${docId}`);
      }
    }

    if (ok) {
      flushed += 1;
    } else {
      remaining.push(item);
    }
  }

  savePendingQueue(remaining);
  return flushed;
}

export interface RemoteQuestionBankEntry {
  id: string;
  mataPelajaran: string;
  kelas: string;
  ujian: Question[];
  latihan: Question[];
  remidial: Question[];
  ujianCount?: number;
  latihanCount?: number;
  remidialCount?: number;
}

function makeSubjectMergeKey(mataPelajaran: string, kelas: string): string {
  return `${mataPelajaran.trim().toLowerCase()}::${normalizeKelas(kelas)}`;
}

/**
 * Menggabungkan bank soal dari Firebase RTDB per pasangan (mataPelajaran, kelas)
 * agar sinkronisasi 1 mapel tidak pernah menghapus bank soal mapel lain yang belum ada di cloud.
 */
export function mergeQuestionBanksBySubject(
  localQuestions: Question[],
  remoteBanks: RemoteQuestionBankEntry[],
  mode: "ujian" | "latihan" | "remidial"
): Question[] {
  const remoteMap = new Map<string, Question[]>();

  for (const bank of remoteBanks) {
    if (!bank.mataPelajaran) continue;
    const key = makeSubjectMergeKey(bank.mataPelajaran, bank.kelas);
    const items =
      mode === "ujian"
        ? bank.ujian
        : mode === "latihan"
        ? bank.latihan
        : bank.remidial;
    const explicitCount =
      mode === "ujian"
        ? bank.ujianCount
        : mode === "latihan"
        ? bank.latihanCount
        : bank.remidialCount;

    if (items.length > 0 || explicitCount === 0) {
      remoteMap.set(key, items);
    }
  }

  if (remoteMap.size === 0) {
    return localQuestions;
  }

  const keptLocal = localQuestions.filter((q) => {
    const key = makeSubjectMergeKey(q.mataPelajaran, q.kelas || "Kelas V");
    return !remoteMap.has(key);
  });

  const mergedRemote: Question[] = [];
  remoteMap.forEach((items) => {
    mergedRemote.push(...items);
  });

  return [...keptLocal, ...mergedRemote];
}

export interface RealtimeDbCallbacks {
  onSubmissionsSnapshot: (remoteSubmissions: StudentSubmission[]) => void;
  onTaskSubmissionsSnapshot?: (remoteTasks: TaskSubmission[]) => void;
  onSettingsSnapshot: (remoteSettings: Partial<AppSettings>) => void;
  onSubjectsSnapshot: (remoteSubjects: SubjectConfig[]) => void;
  onStudentsSnapshot: (remoteStudents: StudentRecord[]) => void;
  onQuestionBanksSnapshot: (remoteBanks: RemoteQuestionBankEntry[]) => void;
  onConnectionChange: (status: "connected" | "offline" | "error", detail?: string) => void;
}

export function subscribeToRealtimeDatabase(callbacks: RealtimeDbCallbacks): () => void {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    callbacks.onConnectionChange("offline", "Sinkronisasi cloud nonaktif (mode lokal).");
    return () => {};
  }

  const unsubscribers: Array<() => void> = [];

  // 0. Live connection monitor (.info/connected)
  const unsubConnected = onValue(ref(runtime.rtdb, ".info/connected"), (snap) => {
    const isConn = snap.val() === true;
    if (isConn) {
      callbacks.onConnectionChange("connected", `Terhubung ke ${runtime.config.databaseURL}`);
      void flushPendingSyncQueue();
    } else {
      callbacks.onConnectionChange("offline", "Offline — cadangan localStorage aktif.");
    }
  });
  unsubscribers.push(unsubConnected);

  // 1. Real-time /hasil_ujian listener (onValue)
  const unsubSubmissions = onValue(
    ref(runtime.rtdb, "hasil_ujian"),
    (snapshot) => {
      callbacks.onConnectionChange("connected", `Sinkronisasi real-time (${runtime.config.databaseURL})`);
      const val = snapshot.val() as Record<string, Record<string, unknown>> | null;
      const list: StudentSubmission[] = [];
      if (val && typeof val === "object") {
        for (const [key, item] of Object.entries(val)) {
          if (item && typeof item === "object") {
            list.push(normalizeSubmissionFromRtdb(key, item));
          }
        }
      }
      callbacks.onSubmissionsSnapshot(list);
    },
    (error) => {
      const info = handleRealtimeDbError(error, OperationType.LIST, "hasil_ujian");
      callbacks.onConnectionChange("error", info.error);
    }
  );
  unsubscribers.push(unsubSubmissions);

  // 2. Real-time /cbt_config listener (settings, subjects/tokens, students)
  const unsubConfig = onValue(
    ref(runtime.rtdb, "cbt_config"),
    (snapshot) => {
      const val = snapshot.val() as Record<string, { payload?: Record<string, unknown> }> | null;
      if (!val || typeof val !== "object") return;

      if (val.settings?.payload && typeof val.settings.payload === "object") {
        callbacks.onSettingsSnapshot(val.settings.payload as Partial<AppSettings>);
      }

      const rawSubjects = toArray<SubjectConfig>(val.subjects?.payload?.items);
      if (rawSubjects.length > 0) {
        callbacks.onSubjectsSnapshot(
          sanitizeSubjectList(
            rawSubjects.map((s) => ({
              ...s,
              kelas: normalizeKelas(s.kelas),
            }))
          )
        );
      }

      const rawStudents = toArray<StudentRecord>(val.students?.payload?.items);
      if (rawStudents.length > 0) {
        callbacks.onStudentsSnapshot(
          rawStudents.map((st) => ({
            ...st,
            kelas: normalizeKelas(st.kelas),
          }))
        );
      }
    },
    (error) => {
      handleRealtimeDbError(error, OperationType.LIST, "cbt_config");
    }
  );
  unsubscribers.push(unsubConfig);

  // 3. Real-time /cbt_bank_soal listener (merge per mapel & kelas, tidak menimpa mapel lain)
  const unsubBanks = onValue(
    ref(runtime.rtdb, "cbt_bank_soal"),
    (snapshot) => {
      const val = snapshot.val() as Record<string, Record<string, unknown>> | null;
      if (!val || typeof val !== "object") return;

      const remoteBanks: RemoteQuestionBankEntry[] = [];

      for (const [key, bank] of Object.entries(val)) {
        if (!bank || typeof bank !== "object") continue;
        const fallbackKelas = normalizeKelas(String(bank.kelas || "Kelas V"));
        const ujian = toArray<Partial<Question>>(bank.ujian).map((q) =>
          normalizeQuestionFromRtdb(q, fallbackKelas)
        );
        const latihan = toArray<Partial<Question>>(bank.latihan).map((q) =>
          normalizeQuestionFromRtdb(q, fallbackKelas)
        );
        const remidial = toArray<Partial<Question>>(bank.remidial).map((q) =>
          normalizeQuestionFromRtdb(q, fallbackKelas)
        );
        const mataPelajaran =
          String(bank.mataPelajaran || "").trim() ||
          ujian[0]?.mataPelajaran ||
          latihan[0]?.mataPelajaran ||
          remidial[0]?.mataPelajaran ||
          "";
        if (!mataPelajaran) continue;

        remoteBanks.push({
          id: String(bank.id || key),
          mataPelajaran,
          kelas: fallbackKelas,
          ujian,
          latihan,
          remidial,
          ujianCount: typeof bank.ujianCount === "number" ? bank.ujianCount : undefined,
          latihanCount: typeof bank.latihanCount === "number" ? bank.latihanCount : undefined,
          remidialCount: typeof bank.remidialCount === "number" ? bank.remidialCount : undefined,
        });
      }

      if (remoteBanks.length > 0) {
        callbacks.onQuestionBanksSnapshot(remoteBanks);
      }
    },
    (error) => {
      handleRealtimeDbError(error, OperationType.LIST, "cbt_bank_soal");
    }
  );
  unsubscribers.push(unsubBanks);

  // 4. Real-time /hasil_tugas listener (nilai Tugas siswa skala 100)
  if (callbacks.onTaskSubmissionsSnapshot) {
    const onTaskCb = callbacks.onTaskSubmissionsSnapshot;
    const unsubTasks = onValue(
      ref(runtime.rtdb, "hasil_tugas"),
      (snapshot) => {
        const val = snapshot.val() as Record<string, Record<string, unknown>> | null;
        const list: TaskSubmission[] = [];
        if (val && typeof val === "object") {
          for (const [key, item] of Object.entries(val)) {
            if (item && typeof item === "object") {
              list.push(normalizeTaskSubmissionFromRtdb(key, item));
            }
          }
        }
        onTaskCb(list);
      },
      (error) => {
        handleRealtimeDbError(error, OperationType.LIST, "hasil_tugas");
      }
    );
    unsubscribers.push(unsubTasks);
  }

  return () => {
    unsubscribers.forEach((u) => {
      try {
        u();
      } catch {
        // ignore unsubscribe errors
      }
    });
  };
}

export const RTDB_RULES_REFERENCE = `{
  "rules": {
    "hasil_ujian": {
      ".read": true,
      ".write": true
    },
    "hasil_tugas": {
      ".read": true,
      ".write": true
    },
    "cbt_config": {
      ".read": true,
      ".write": true
    },
    "cbt_bank_soal": {
      ".read": true,
      ".write": true
    }
  }
}`;
