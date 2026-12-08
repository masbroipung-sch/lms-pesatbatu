export const MAX_EXAM_ATTEMPTS = 3;

export enum UserRole {
  SISWA = "siswa",
  GURU = "guru",
  ADMIN = "admin",
}

export enum TipeSoal {
  PG = "pg",
  PG_KOMPLEKS = "pg_kompleks",
  ISIAN_SINGKAT = "isian_singkat",
  URAIAN = "uraian",
}

export interface FirebaseConfigData {
  databaseURL: string;
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

export interface FirebaseStoredPreference {
  enabled: boolean;
  useCustomConfig: boolean;
  customConfig?: FirebaseConfigData;
}

export interface AppSettings {
  judulAplikasi: string;
  ukuranFontJudul?: number;
  namaSekolah: string;
  tahunAjaran: string;
  logoUrl: string;
  passwordAdmin: string;
  passwordGuru: string;
  passwordAdminHash?: string;
  passwordGuruHash?: string;
  tampilkanNilaiKeSiswa: boolean;
  googleSheetsWebhookUrl?: string;
  googleSheetsAutoSend?: boolean;
  subjudulLogin?: string;
  deskripsiLogin?: string;
  judulKartuLogin?: string;
  subjudulKartuLogin?: string;
  teksFooterLogin?: string;
  labelPortalSiswa?: string;
  deskripsiPortalSiswa?: string;
  judulDaftarUjian?: string;
  judulRiwayatHasil?: string;
  labelLatihanMandiri?: string;
  judulLatihanMandiri?: string;
  deskripsiLatihanMandiri?: string;
  labelLaporanHasil?: string;
  deskripsiPanelAdmin?: string;
  aksesMenuRemidial?: boolean;
  aksesMenuTugas?: boolean;
  pengaturanPaketSoal?: Record<string, QuestionPackageRule>;
}

export type QuestionBankMode = "ujian" | "latihan" | "remidial";

export interface QuestionPackageRule {
  jumlahSoal?: number;
  bentukSoal?: TipeSoal[];
  kuotaPerBentuk?: Partial<Record<TipeSoal, number>>;
}

export interface SubjectConfig {
  id: string;
  nama: string;
  kode: string;
  kelas?: string;
  deskripsi: string;
  durasiMenit: number;
  kktp: number;
  token: string;
  aktif: boolean;
}

export interface Question {
  id: string;
  mataPelajaran: string;
  kelas?: string;
  tipeSoal: TipeSoal;
  kodeTP: string;
  deskripsiTP: string;
  tingkatKesulitan?: "Mudah" | "Sedang" | "Sukar";
  pertanyaan: string;
  gambarUrl?: string;
  gambarAlt?: string;
  opsiJawaban: string[];
  kunciJawaban: string | string[];
  rubrik: string;
  bobotSkor: number;
}

export type StudentGender = "L" | "P";

export type AttitudeAspectKey =
  | "kedisiplinan"
  | "tanggungJawab"
  | "kemandirian"
  | "sosial"
  | "percayaDiri"
  | "kebiasaanBelajar"
  | "karakter";

export type AttitudeRating = "sangat_baik" | "baik" | "perlu_bimbingan";

export type StudentAttitudeAssessment = Partial<Record<AttitudeAspectKey, AttitudeRating>>;

export interface StudentRecord {
  id: string;
  nama: string;
  kelas: string;
  noAbsen: number;
  jenisKelamin?: StudentGender;
  penilaianSikap?: StudentAttitudeAssessment;
}

export interface QuestionScoreDetail {
  questionId: string;
  tipeSoal: TipeSoal;
  kodeTP: string;
  deskripsiTP: string;
  jawabanSiswa: string | string[];
  skorDiperoleh: number;
  bobotMaksimal: number;
  benar: boolean;
  dinilaiOleh: "sistem" | "ai" | "guru" | "menunggu";
  catatanAI?: string;
  catatanGuru?: string;
  statusKualitas?: "Sangat Baik" | "Baik" | "Cukup" | "Perlu Perbaikan";
}

export interface TPAnalysisItem {
  kodeTP: string;
  deskripsiTP: string;
  skorDiperoleh: number;
  bobotMaksimal: number;
  persentase: number;
  tercapai: boolean;
}

export interface ViolationLog {
  pelanggaranKe: number;
  waktu: string;
  alasan: string;
}

export type JenisAsesmen = "utama" | "remidial";
export type StatusRemidial = "tuntas" | "perlu_remidial" | "sudah_remidial";

export interface StudentSubmission {
  id: string;
  studentId: string;
  namaSiswa: string;
  kelas: string;
  noAbsen: number;
  mataPelajaran: string;
  jenisAsesmen?: JenisAsesmen;
  waktuMulai: string;
  waktuSelesai: string;
  durasiDetik: number;
  skorAkhir: number;
  skorAsli?: number;
  nilaiFinal?: number;
  totalPoinDiperoleh: number;
  totalPoinMaksimal: number;
  kktp: number;
  tuntas: boolean;
  statusRemidial?: StatusRemidial;
  perluTinjauanGuru: boolean;
  sudahDitinjauGuru: boolean;
  attemptNumber?: number;
  jumlahPelanggaran?: number;
  riwayatPelanggaran?: ViolationLog[];
  autoSubmitPelanggaran?: boolean;
  sheetsSyncStatus?: "pending" | "sent" | "failed";
  sheetsSyncMessage?: string;
  sheetsSyncedAt?: string;
  examToken?: string;
  reviewerRole?: "guru" | "admin";
  firebaseSyncStatus?: "synced" | "pending" | "offline";
  detailJawaban: QuestionScoreDetail[];
  analisisTP: TPAnalysisItem[];
}

export interface TaskSubmission {
  id: string;
  studentId: string;
  namaSiswa: string;
  kelas: string;
  noAbsen: number;
  mataPelajaran: string;
  waktuSelesai: string;
  skorAkhir: number;
  totalPoinDiperoleh: number;
  totalPoinMaksimal: number;
  kktp: number;
  attemptNumber?: number;
  firebaseSyncStatus?: "synced" | "pending" | "offline";
  detailJawaban: QuestionScoreDetail[];
  analisisTP: TPAnalysisItem[];
}

export interface AppDataState {
  settings: AppSettings;
  subjects: SubjectConfig[];
  questions: Question[];
  practiceQuestions: Question[];
  remedialQuestions: Question[];
  students: StudentRecord[];
  submissions: StudentSubmission[];
  taskSubmissions: TaskSubmission[];
}

export interface ActiveSession {
  role: UserRole;
  student?: {
    id: string;
    nama: string;
    kelas: string;
    noAbsen: number;
    jenisKelamin?: StudentGender;
  };
  displayName: string;
}

export interface InProgressExam {
  subjectId: string;
  mataPelajaran: string;
  jenisAsesmen?: JenisAsesmen;
  studentKey: string;
  startedAt: number;
  durationSeconds: number;
  answers: Record<string, string | string[]>;
  flagged: string[];
  currentIndex: number;
  violationCount?: number;
  violationLogs?: ViolationLog[];
}
