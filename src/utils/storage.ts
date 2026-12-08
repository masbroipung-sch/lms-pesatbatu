import { DEFAULT_APP_DATA } from "../data/defaultData";
import { BJAWA_EXAM_QUESTIONS, BJAWA_PRACTICE_QUESTIONS } from "../data/subjects/bahasaJawa";
import {
  BINGGRIS_VI_EXAM_QUESTIONS,
  BINGGRIS_VI_PRACTICE_QUESTIONS,
} from "../data/subjects/binggrisKelas6";
import { KKA_VI_EXAM_QUESTIONS, KKA_VI_PRACTICE_QUESTIONS } from "../data/subjects/kkaKelas6";
import {
  ActiveSession,
  AppDataState,
  AttitudeAspectKey,
  AttitudeRating,
  InProgressExam,
  Question,
  StudentAttitudeAssessment,
} from "../types/cbt";
import { normalizeKelas } from "./classAccess";
import { isMatematikaSubject, stripAuthorFromDescription } from "./subjectThemes";
import {
  buildDefaultRemedialQuestionsForSubject,
  REMEDIAL_QUESTION_COUNT,
} from "./remedial";
import { inferStudentGender } from "./avatar";
import { sanitizeQuestionPackageRules } from "./questionPackage";

const DATA_KEY = "cbt_emerald_v3_data";
const SESSION_KEY = "cbt_emerald_v3_session";
const THEME_KEY = "cbt_emerald_v3_theme";
const EXAM_PROGRESS_KEY = "cbt_emerald_v3_exam_progress";
const DURATION_90M_BJAWA_MIGRATION_KEY = "cbt_emerald_v3_migrated_90m_bjawa";
const KELAS_VI_BING_KKA_MIGRATION_KEY = "cbt_emerald_v3_migrated_kelas6_bing_kka_v2";
const CLEAN_SUBJECT_TITLES_MIGRATION_KEY = "cbt_emerald_v3_migrated_clean_subject_titles_v1";
const RESTORE_MISSING_BANKS_MIGRATION_KEY = "cbt_emerald_v3_restore_missing_banks_v1";
const CLEAN_AUTHOR_AND_MTK_KKM70_MIGRATION_KEY = "cbt_emerald_v3_clean_author_mtk_kkm70_v1";
const REMEDIAL_BANK_MIGRATION_KEY = "cbt_emerald_v3_remedial_bank_v1";
const RENAME_LATIHAN_TO_TUGAS_MIGRATION_KEY = "cbt_emerald_v3_tugas_rename_v1";
const AUDREY_GENDER_FIX_MIGRATION_KEY = "cbt_emerald_v3_audrey_male_v1";
const EMBEDDED_VERSION_KEY = "cbt_emerald_v3_embedded_version";

declare global {
  interface Window {
    __CBT_EMBEDDED_DATA__?: Partial<AppDataState>;
    __CBT_EMBEDDED_VERSION__?: string;
  }
}

function getBaseDefaultData(): AppDataState {
  if (typeof window !== "undefined" && window.__CBT_EMBEDDED_DATA__) {
    return normalizeAppData(window.__CBT_EMBEDDED_DATA__);
  }
  return structuredClone(DEFAULT_APP_DATA);
}

function normalizeAppData(raw: Partial<AppDataState>): AppDataState {
  const subjects = (Array.isArray(raw.subjects) ? raw.subjects : DEFAULT_APP_DATA.subjects).map(
    (s) => ({
      ...s,
      kelas: normalizeKelas(s.kelas),
      deskripsi: stripAuthorFromDescription(s.deskripsi || ""),
    })
  );
  const questions = (
    Array.isArray(raw.questions) ? raw.questions : DEFAULT_APP_DATA.questions
  ).map((q) => ({
    ...q,
    kelas: normalizeKelas(q.kelas),
  }));
  const practiceQuestions = (
    Array.isArray(raw.practiceQuestions)
      ? raw.practiceQuestions
      : DEFAULT_APP_DATA.practiceQuestions
  ).map((q) => ({
    ...q,
    kelas: normalizeKelas(q.kelas),
  }));
  const remedialQuestions = (
    Array.isArray(raw.remedialQuestions) && raw.remedialQuestions.length > 0
      ? raw.remedialQuestions
      : DEFAULT_APP_DATA.remedialQuestions
  ).map((q) => ({
    ...q,
    kelas: normalizeKelas(q.kelas),
  }));
  const defaultGenderById = new Map(
    DEFAULT_APP_DATA.students.map((st) => [st.id, st.jenisKelamin])
  );
  const sanitizeAttitude = (rawAtt: unknown): StudentAttitudeAssessment | undefined => {
    if (!rawAtt || typeof rawAtt !== "object") return undefined;
    const validKeys: AttitudeAspectKey[] = [
      "kedisiplinan",
      "tanggungJawab",
      "kemandirian",
      "sosial",
      "percayaDiri",
      "kebiasaanBelajar",
      "karakter",
    ];
    const out: StudentAttitudeAssessment = {};
    let hasAny = false;
    for (const k of validKeys) {
      const val = (rawAtt as Record<string, unknown>)[k];
      if (val === "sangat_baik" || val === "baik" || val === "perlu_bimbingan") {
        out[k] = val as AttitudeRating;
        hasAny = true;
      }
    }
    return hasAny ? out : undefined;
  };

  const students = (Array.isArray(raw.students) ? raw.students : DEFAULT_APP_DATA.students).map(
    (st) => {
      const cleanAttitude = sanitizeAttitude(st.penilaianSikap);
      return {
        ...st,
        kelas: normalizeKelas(st.kelas),
        jenisKelamin: inferStudentGender(
          st.nama,
          st.jenisKelamin || defaultGenderById.get(st.id)
        ),
        ...(cleanAttitude ? { penilaianSikap: cleanAttitude } : { penilaianSikap: undefined }),
      };
    }
  );

  const cleanPackageRules = sanitizeQuestionPackageRules(raw.settings?.pengaturanPaketSoal);

  return {
    settings: {
      ...DEFAULT_APP_DATA.settings,
      ...(raw.settings || {}),
      aksesMenuRemidial: Boolean(raw.settings?.aksesMenuRemidial),
      aksesMenuTugas: Boolean(raw.settings?.aksesMenuTugas),
      ...(cleanPackageRules ? { pengaturanPaketSoal: cleanPackageRules } : { pengaturanPaketSoal: undefined }),
    },
    subjects,
    questions,
    practiceQuestions,
    remedialQuestions,
    students,
    submissions: Array.isArray(raw.submissions) ? raw.submissions : DEFAULT_APP_DATA.submissions,
    taskSubmissions: Array.isArray(raw.taskSubmissions)
      ? raw.taskSubmissions
      : DEFAULT_APP_DATA.taskSubmissions,
  };
}

export function loadAppData(): AppDataState {
  const baseData = getBaseDefaultData();
  const embeddedVersion =
    typeof window !== "undefined" && typeof window.__CBT_EMBEDDED_VERSION__ === "string"
      ? window.__CBT_EMBEDDED_VERSION__
      : "";

  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) {
      localStorage.setItem(DURATION_90M_BJAWA_MIGRATION_KEY, "1");
      localStorage.setItem(KELAS_VI_BING_KKA_MIGRATION_KEY, "1");
      localStorage.setItem(CLEAN_SUBJECT_TITLES_MIGRATION_KEY, "1");
      localStorage.setItem(RESTORE_MISSING_BANKS_MIGRATION_KEY, "1");
      localStorage.setItem(CLEAN_AUTHOR_AND_MTK_KKM70_MIGRATION_KEY, "1");
      localStorage.setItem(REMEDIAL_BANK_MIGRATION_KEY, "1");
      localStorage.setItem(RENAME_LATIHAN_TO_TUGAS_MIGRATION_KEY, "1");
      localStorage.setItem(AUDREY_GENDER_FIX_MIGRATION_KEY, "1");
      if (embeddedVersion) {
        localStorage.setItem(EMBEDDED_VERSION_KEY, embeddedVersion);
      }
      saveAppData(baseData);
      return structuredClone(baseData);
    }
    const parsed = JSON.parse(raw) as Partial<AppDataState>;
    const normalized = normalizeAppData(parsed);

    // Jika file index.html mandiri diperbarui dengan versi snapshot baru, sinkronkan konfigurasi/bank soal
    // sambil mempertahankan riwayat pengerjaan siswa yang sudah tersimpan di browser ini.
    if (embeddedVersion && localStorage.getItem(EMBEDDED_VERSION_KEY) !== embeddedVersion) {
      const mergedUpdated: AppDataState = {
        ...baseData,
        submissions:
          normalized.submissions.length > 0 ? normalized.submissions : baseData.submissions,
      };
      localStorage.setItem(DURATION_90M_BJAWA_MIGRATION_KEY, "1");
      localStorage.setItem(KELAS_VI_BING_KKA_MIGRATION_KEY, "1");
      localStorage.setItem(CLEAN_SUBJECT_TITLES_MIGRATION_KEY, "1");
      localStorage.setItem(EMBEDDED_VERSION_KEY, embeddedVersion);
      saveAppData(mergedUpdated);
      return structuredClone(mergedUpdated);
    }

    // Migrasi satu kali untuk memperbarui durasi menjadi 90 menit & mengaktifkan Bahasa Jawa
    if (!localStorage.getItem(DURATION_90M_BJAWA_MIGRATION_KEY)) {
      const bjawaSubject = DEFAULT_APP_DATA.subjects.find((s) => s.id === "subj-bd-v");
      let hasBdSubject = false;

      normalized.subjects = normalized.subjects.map((s) => {
        if (s.id === "subj-bd-v" && bjawaSubject) {
          hasBdSubject = true;
          return {
            ...s,
            nama: bjawaSubject.nama,
            deskripsi: bjawaSubject.deskripsi,
            aktif: true,
            durasiMenit: 90,
          };
        }
        return { ...s, durasiMenit: 90 };
      });

      if (!hasBdSubject && bjawaSubject) {
        normalized.subjects.push(structuredClone(bjawaSubject));
      }

      const existingQIds = new Set(normalized.questions.map((q) => q.id));
      BJAWA_EXAM_QUESTIONS.forEach((q) => {
        if (!existingQIds.has(q.id)) {
          normalized.questions.push(structuredClone(q));
        }
      });

      const existingPracticeIds = new Set(normalized.practiceQuestions.map((q) => q.id));
      BJAWA_PRACTICE_QUESTIONS.forEach((q) => {
        if (!existingPracticeIds.has(q.id)) {
          normalized.practiceQuestions.push(structuredClone(q));
        }
      });

      localStorage.setItem(DURATION_90M_BJAWA_MIGRATION_KEY, "1");
      saveAppData(normalized);
    }

    // Migrasi satu kali untuk menambahkan data siswa Kelas VI, B. Inggris VI, dan KKA VI
    if (!localStorage.getItem(KELAS_VI_BING_KKA_MIGRATION_KEY)) {
      if (normalized.settings.tahunAjaran.includes("Kelas V (Lima)")) {
        normalized.settings.tahunAjaran = DEFAULT_APP_DATA.settings.tahunAjaran;
      }

      const existingSubjIds = new Set(normalized.subjects.map((s) => s.id));
      DEFAULT_APP_DATA.subjects
        .filter((s) => s.id === "subj-binggris-vi" || s.id === "subj-kka-vi")
        .forEach((s) => {
          if (!existingSubjIds.has(s.id)) {
            normalized.subjects.push(structuredClone(s));
          }
        });

      const existingStudentIds = new Set(normalized.students.map((st) => st.id));
      DEFAULT_APP_DATA.students.forEach((st) => {
        if (!existingStudentIds.has(st.id)) {
          normalized.students.push(structuredClone(st));
        }
      });

      const existingQIds = new Set(normalized.questions.map((q) => q.id));
      [...BINGGRIS_VI_EXAM_QUESTIONS, ...KKA_VI_EXAM_QUESTIONS].forEach((q) => {
        if (!existingQIds.has(q.id)) {
          normalized.questions.push(structuredClone(q));
        }
      });

      const existingPracticeIds = new Set(normalized.practiceQuestions.map((q) => q.id));
      [...BINGGRIS_VI_PRACTICE_QUESTIONS, ...KKA_VI_PRACTICE_QUESTIONS].forEach((q) => {
        if (!existingPracticeIds.has(q.id)) {
          normalized.practiceQuestions.push(structuredClone(q));
        }
      });

      localStorage.setItem(KELAS_VI_BING_KKA_MIGRATION_KEY, "1");
      saveAppData(normalized);
    }

    // Migrasi satu kali untuk membersihkan tulisan "Asesmen Sumatif ..." pada deskripsi/nama mata pelajaran bawaan
    if (!localStorage.getItem(CLEAN_SUBJECT_TITLES_MIGRATION_KEY)) {
      const defaultById = new Map(DEFAULT_APP_DATA.subjects.map((s) => [s.id, s]));
      normalized.subjects = normalized.subjects.map((s) => {
        const def = defaultById.get(s.id);
        const cleanedDesc =
          s.deskripsi.startsWith("Asesmen Sumatif") && def
            ? def.deskripsi
            : s.deskripsi.replace(/^Asesmen Sumatif[^—-]*[—-]\s*/i, "");
        const cleanedNama = s.nama.replace(/^Asesmen Sumatif[^—-]*[—-]\s*/i, "").trim();
        return {
          ...s,
          nama: cleanedNama || s.nama,
          deskripsi: cleanedDesc,
        };
      });
      localStorage.setItem(CLEAN_SUBJECT_TITLES_MIGRATION_KEY, "1");
      saveAppData(normalized);
    }

    // Pemulihan otomatis bank soal mapel bawaan yang sempat terhapus oleh sinkronisasi parsial cloud,
    // tanpa menimpa mapel yang sudah ada/diedit pengguna (mis. Bahasa Indonesia Kelas V).
    if (!localStorage.getItem(RESTORE_MISSING_BANKS_MIGRATION_KEY)) {
      const makeKey = (mapel: string, kelas?: string) =>
        `${mapel.trim().toLowerCase()}::${normalizeKelas(kelas)}`;

      const existingExamBanks = new Set(
        normalized.questions.map((q) => makeKey(q.mataPelajaran, q.kelas))
      );
      const existingPracticeBanks = new Set(
        normalized.practiceQuestions.map((q) => makeKey(q.mataPelajaran, q.kelas))
      );

      let restored = false;

      DEFAULT_APP_DATA.questions.forEach((q) => {
        const k = makeKey(q.mataPelajaran, q.kelas);
        if (!existingExamBanks.has(k)) {
          normalized.questions.push(structuredClone(q));
          restored = true;
        }
      });

      DEFAULT_APP_DATA.practiceQuestions.forEach((q) => {
        const k = makeKey(q.mataPelajaran, q.kelas);
        if (!existingPracticeBanks.has(k)) {
          normalized.practiceQuestions.push(structuredClone(q));
          restored = true;
        }
      });

      localStorage.setItem(RESTORE_MISSING_BANKS_MIGRATION_KEY, "1");
      if (restored) {
        saveAppData(normalized);
      }
    }

    // Migrasi satu kali: hapus nama penyusun soal & set KKM/KKTP Matematika menjadi 70
    if (!localStorage.getItem(CLEAN_AUTHOR_AND_MTK_KKM70_MIGRATION_KEY)) {
      normalized.subjects = normalized.subjects.map((s) => ({
        ...s,
        deskripsi: stripAuthorFromDescription(s.deskripsi || ""),
        kktp: isMatematikaSubject(s) && Number(s.kktp) === 75 ? 70 : s.kktp,
      }));
      localStorage.setItem(CLEAN_AUTHOR_AND_MTK_KKM70_MIGRATION_KEY, "1");
      saveAppData(normalized);
    }

    // Migrasi satu kali: lengkapi bank soal remidial (5 soal per mata pelajaran)
    if (!localStorage.getItem(REMEDIAL_BANK_MIGRATION_KEY)) {
      const nextRemedial: Question[] = [...normalized.remedialQuestions];
      let added = false;

      for (const subj of normalized.subjects) {
        const subjKelas = normalizeKelas(subj.kelas);
        const existingCount = nextRemedial.filter(
          (q) =>
            q.mataPelajaran === subj.nama && normalizeKelas(q.kelas) === subjKelas
        ).length;
        if (existingCount === 0) {
          const generated = buildDefaultRemedialQuestionsForSubject(
            subj,
            normalized.questions,
            normalized.practiceQuestions
          ).slice(0, REMEDIAL_QUESTION_COUNT);
          nextRemedial.push(...generated);
          added = true;
        }
      }

      if (added) {
        normalized.remedialQuestions = nextRemedial;
        saveAppData(normalized);
      }
      localStorage.setItem(REMEDIAL_BANK_MIGRATION_KEY, "1");
    }

    // Migrasi satu kali: ubah teks bawaan "Latihan Mandiri" menjadi "Tugas"
    if (!localStorage.getItem(RENAME_LATIHAN_TO_TUGAS_MIGRATION_KEY)) {
      let changed = false;
      if (
        !normalized.settings.labelLatihanMandiri ||
        normalized.settings.labelLatihanMandiri.includes("MODE BELAJAR TERBUKA")
      ) {
        normalized.settings.labelLatihanMandiri = DEFAULT_APP_DATA.settings.labelLatihanMandiri;
        changed = true;
      }
      if (
        !normalized.settings.judulLatihanMandiri ||
        normalized.settings.judulLatihanMandiri === "Latihan Mandiri & Pembahasan"
      ) {
        normalized.settings.judulLatihanMandiri = DEFAULT_APP_DATA.settings.judulLatihanMandiri;
        changed = true;
      }
      if (
        !normalized.settings.deskripsiLatihanMandiri ||
        normalized.settings.deskripsiLatihanMandiri.startsWith("Asah pemahamanmu sebelum ujian")
      ) {
        normalized.settings.deskripsiLatihanMandiri =
          DEFAULT_APP_DATA.settings.deskripsiLatihanMandiri;
        changed = true;
      }
      localStorage.setItem(RENAME_LATIHAN_TO_TUGAS_MIGRATION_KEY, "1");
      if (changed) {
        saveAppData(normalized);
      }
    }

    // Migrasi satu kali: perbaiki jenis kelamin Audrey menjadi Laki-laki (cowok)
    if (!localStorage.getItem(AUDREY_GENDER_FIX_MIGRATION_KEY)) {
      let audreyChanged = false;
      normalized.students = normalized.students.map((st) => {
        if (st.id === "stu-vi-6" || st.nama.toLowerCase().includes("audrey")) {
          if (st.jenisKelamin !== "L") {
            audreyChanged = true;
            return { ...st, jenisKelamin: "L" };
          }
        }
        return st;
      });
      if (audreyChanged) {
        saveAppData(normalized);
      }
      try {
        const rawSess = localStorage.getItem(SESSION_KEY);
        if (rawSess) {
          const parsedSess = JSON.parse(rawSess) as ActiveSession;
          if (
            parsedSess?.student &&
            (parsedSess.student.id === "stu-vi-6" ||
              parsedSess.student.nama.toLowerCase().includes("audrey"))
          ) {
            parsedSess.student.jenisKelamin = "L";
            localStorage.setItem(SESSION_KEY, JSON.stringify(parsedSess));
          }
        }
      } catch {
        // ignore session parse errors
      }
      localStorage.setItem(AUDREY_GENDER_FIX_MIGRATION_KEY, "1");
    }

    return normalized;
  } catch {
    return structuredClone(baseData);
  }
}

export function saveAppData(data: AppDataState): void {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
  } catch (err) {
    console.error("Gagal menyimpan ke localStorage:", err);
  }
}

export function resetAppData(): AppDataState {
  const fresh = getBaseDefaultData();
  saveAppData(fresh);
  return fresh;
}

export function loadSession(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveSession;
  } catch {
    return null;
  }
}

export function saveSession(session: ActiveSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export function loadTheme(): "light" | "dark" {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function saveTheme(theme: "light" | "dark"): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function loadInProgressExam(): InProgressExam | null {
  try {
    const raw = localStorage.getItem(EXAM_PROGRESS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as InProgressExam;
  } catch {
    return null;
  }
}

export function saveInProgressExam(exam: InProgressExam): void {
  localStorage.setItem(EXAM_PROGRESS_KEY, JSON.stringify(exam));
}

export function clearInProgressExam(): void {
  localStorage.removeItem(EXAM_PROGRESS_KEY);
}

export function generateRandomToken(kodeMapel?: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 5; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const cleanPrefix = (kodeMapel || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 3)
    .toUpperCase();
  return cleanPrefix ? `${cleanPrefix}-${suffix}` : suffix;
}

export function validateImportedData(raw: unknown): { ok: true; data: AppDataState } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Format file JSON tidak valid." };
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.settings || typeof obj.settings !== "object") {
    return { ok: false, error: "Data 'settings' tidak ditemukan dalam file backup." };
  }
  if (!Array.isArray(obj.subjects) || !Array.isArray(obj.questions) || !Array.isArray(obj.students)) {
    return { ok: false, error: "Struktur backup harus memuat daftar subjects, questions, dan students." };
  }
  const merged = normalizeAppData({
    settings: { ...DEFAULT_APP_DATA.settings, ...(obj.settings as AppDataState["settings"]) },
    subjects: obj.subjects as AppDataState["subjects"],
    questions: obj.questions as AppDataState["questions"],
    practiceQuestions: Array.isArray(obj.practiceQuestions)
      ? (obj.practiceQuestions as AppDataState["practiceQuestions"])
      : DEFAULT_APP_DATA.practiceQuestions,
    remedialQuestions: Array.isArray(obj.remedialQuestions)
      ? (obj.remedialQuestions as AppDataState["remedialQuestions"])
      : DEFAULT_APP_DATA.remedialQuestions,
    students: obj.students as AppDataState["students"],
    submissions: Array.isArray(obj.submissions) ? (obj.submissions as AppDataState["submissions"]) : [],
    taskSubmissions: Array.isArray(obj.taskSubmissions)
      ? (obj.taskSubmissions as AppDataState["taskSubmissions"])
      : [],
  });
  return { ok: true, data: merged };
}
