import {
  AppSettings,
  Question,
  QuestionBankMode,
  QuestionPackageRule,
  SubjectConfig,
  TipeSoal,
} from "../types/cbt";
import { getQuestionClass, isSameClass, normalizeKelas } from "./classAccess";
import { REMEDIAL_QUESTION_COUNT } from "./remedial";

export const ALL_QUESTION_TYPES: TipeSoal[] = [
  TipeSoal.PG,
  TipeSoal.PG_KOMPLEKS,
  TipeSoal.ISIAN_SINGKAT,
  TipeSoal.URAIAN,
];

function slugSegment(val: string): string {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Generates a Firebase RTDB-safe key (no ., #, $, [, ], /) for a subject+class+mode rule.
 */
export function makeQuestionPackageKey(
  mataPelajaran: string,
  kelas: string | undefined,
  mode: QuestionBankMode
): string {
  const normKelas = slugSegment(normalizeKelas(kelas));
  const normMapel = slugSegment(mataPelajaran);
  return `${normKelas}__${normMapel}__${mode}`;
}

export function sanitizeQuestionPackageRules(
  raw: unknown
): Record<string, QuestionPackageRule> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, QuestionPackageRule> = {};
  let hasAny = false;

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const safeKey = key.replace(/[.#$[\]/]/g, "_").trim();
    if (!safeKey || !value || typeof value !== "object") continue;

    const obj = value as Record<string, unknown>;
    const rule: QuestionPackageRule = {};

    if (typeof obj.jumlahSoal === "number" && Number.isFinite(obj.jumlahSoal) && obj.jumlahSoal > 0) {
      rule.jumlahSoal = Math.min(200, Math.max(1, Math.round(obj.jumlahSoal)));
    }

    if (Array.isArray(obj.bentukSoal)) {
      const validShapes = Array.from(
        new Set(
          obj.bentukSoal.filter((t): t is TipeSoal =>
            ALL_QUESTION_TYPES.includes(t as TipeSoal)
          )
        )
      );
      if (validShapes.length > 0) {
        rule.bentukSoal = validShapes;
      }
    }

    if (obj.kuotaPerBentuk && typeof obj.kuotaPerBentuk === "object") {
      const kuota: Partial<Record<TipeSoal, number>> = {};
      let hasKuota = false;
      for (const tipe of ALL_QUESTION_TYPES) {
        const rawCount = (obj.kuotaPerBentuk as Record<string, unknown>)[tipe];
        if (typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount > 0) {
          kuota[tipe] = Math.min(200, Math.round(rawCount));
          hasKuota = true;
        }
      }
      if (hasKuota) {
        rule.kuotaPerBentuk = kuota;
      }
    }

    if (
      rule.jumlahSoal !== undefined ||
      (rule.bentukSoal && rule.bentukSoal.length > 0) ||
      rule.kuotaPerBentuk !== undefined
    ) {
      out[safeKey] = rule;
      hasAny = true;
    }
  }

  return hasAny ? out : undefined;
}

export function resolveQuestionPackageRule(
  settings: AppSettings | undefined,
  mataPelajaran: string,
  kelas: string | undefined,
  mode: QuestionBankMode
): QuestionPackageRule | undefined {
  const map = settings?.pengaturanPaketSoal;
  if (!map) return undefined;
  const key = makeQuestionPackageKey(mataPelajaran, kelas, mode);
  return map[key];
}

/**
 * Selects questions from the given bank pool for a subject+class+mode
 * according to the teacher's configured QuestionPackageRule (jumlah soal, bentuk soal, dan kuota per bentuk).
 */
export function selectQuestionsForPackage(
  pool: Question[],
  mataPelajaran: string,
  kelas: string | undefined,
  mode: QuestionBankMode,
  subjects: SubjectConfig[],
  settings?: AppSettings
): Question[] {
  const normKelas = normalizeKelas(kelas);
  const subjectPool = pool.filter(
    (q) =>
      q.mataPelajaran === mataPelajaran &&
      isSameClass(getQuestionClass(q, subjects), normKelas)
  );

  if (subjectPool.length === 0) return [];

  const rule = resolveQuestionPackageRule(settings, mataPelajaran, normKelas, mode);
  const enabledTypes =
    rule?.bentukSoal && rule.bentukSoal.length > 0 ? rule.bentukSoal : ALL_QUESTION_TYPES;
  const enabledSet = new Set<TipeSoal>(enabledTypes);

  const typeFiltered = subjectPool.filter((q) => enabledSet.has(q.tipeSoal));
  const workingPool = typeFiltered.length > 0 ? typeFiltered : subjectPool;

  // 1. Jika guru mengatur kuota spesifik per bentuk soal
  if (rule?.kuotaPerBentuk) {
    const kuotaEntries = enabledTypes
      .map((t) => ({ tipe: t, limit: Math.max(0, Number(rule.kuotaPerBentuk?.[t] || 0)) }))
      .filter((entry) => entry.limit > 0);

    if (kuotaEntries.length > 0) {
      const selectedIds = new Set<string>();
      for (const { tipe, limit } of kuotaEntries) {
        const matches = workingPool.filter((q) => q.tipeSoal === tipe).slice(0, limit);
        matches.forEach((m) => selectedIds.add(m.id));
      }
      if (selectedIds.size > 0) {
        const ordered = workingPool.filter((q) => selectedIds.has(q.id));
        if (rule.jumlahSoal && rule.jumlahSoal > 0 && ordered.length > rule.jumlahSoal) {
          return ordered.slice(0, rule.jumlahSoal);
        }
        return ordered;
      }
    }
  }

  // 2. Tentukan target jumlah soal (default Remidial = 5, Ujian/Tugas = semua yang tersedia jika belum diatur)
  const targetCount =
    rule?.jumlahSoal && rule.jumlahSoal > 0
      ? rule.jumlahSoal
      : mode === "remidial"
      ? REMEDIAL_QUESTION_COUNT
      : 0;

  if (targetCount <= 0 || workingPool.length <= targetCount) {
    return workingPool;
  }

  // Ambil secara proporsional / round-robin antar bentuk soal yang aktif & tersedia
  const buckets = new Map<TipeSoal, Question[]>();
  for (const t of enabledTypes) {
    const items = workingPool.filter((q) => q.tipeSoal === t);
    if (items.length > 0) buckets.set(t, items);
  }

  const activeBucketKeys = Array.from(buckets.keys());
  if (activeBucketKeys.length <= 1) {
    return workingPool.slice(0, targetCount);
  }

  const pickedIds = new Set<string>();
  const cursors = new Map<TipeSoal, number>(activeBucketKeys.map((k) => [k, 0]));

  while (pickedIds.size < targetCount) {
    let progressed = false;
    for (const k of activeBucketKeys) {
      if (pickedIds.size >= targetCount) break;
      const list = buckets.get(k) || [];
      const idx = cursors.get(k) || 0;
      if (idx < list.length) {
        pickedIds.add(list[idx].id);
        cursors.set(k, idx + 1);
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return workingPool.filter((q) => pickedIds.has(q.id));
}

/**
 * Compresses an uploaded image file to a lightweight Data URL suitable for localStorage & Firebase RTDB.
 */
export async function compressQuestionImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("File harus berupa gambar (PNG, JPG, WebP, GIF, atau SVG).");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Ukuran file gambar maksimal 5 MB.");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Gagal membaca file gambar."));
    };
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });

  if (file.type === "image/svg+xml" && rawDataUrl.length <= 280000) {
    return rawDataUrl;
  }
  if (rawDataUrl.length <= 180000) {
    return rawDataUrl;
  }

  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let encoded = canvas.toDataURL("image/webp", 0.8);
      if (!encoded.startsWith("data:image/webp")) {
        encoded = canvas.toDataURL("image/jpeg", 0.8);
      }
      if (encoded.length > 350000) {
        encoded = canvas.toDataURL("image/jpeg", 0.62);
      }
      resolve(encoded);
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
