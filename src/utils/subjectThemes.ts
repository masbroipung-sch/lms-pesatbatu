import { SubjectConfig } from "../types/cbt";

export type SubjectIconKey =
  | "pkn"
  | "bindo"
  | "matematika"
  | "bjawa"
  | "binggris"
  | "plh"
  | "kka"
  | "senirupa"
  | "ipas"
  | "pjok"
  | "agama"
  | "default";

export interface SubjectTheme {
  key: SubjectIconKey;
  label: string;
  cardSurface: string;
  topBar: string;
  iconWrap: string;
  codeText: string;
  titleText: string;
  descText: string;
  statsBox: string;
  statsLabel: string;
  statsValue: string;
  primaryBtn: string;
  secondaryBtn: string;
  accentText: string;
  statusReadyText: string;
}

const SUBJECT_THEMES: Record<SubjectIconKey, SubjectTheme> = {
  // PPKn — Crimson Rose (Kebangsaan & Pancasila)
  pkn: {
    key: "pkn",
    label: "Crimson Kebangsaan",
    cardSurface:
      "bg-gradient-to-br from-rose-50/90 via-white to-red-50/45 dark:from-rose-950/38 dark:via-[#132c25] dark:to-rose-950/20 border border-rose-200/75 dark:border-rose-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(225,29,72,0.09)] hover:border-rose-300 dark:hover:border-rose-400/40",
    topBar: "bg-gradient-to-r from-rose-500 via-red-500 to-rose-400",
    iconWrap:
      "bg-rose-600/12 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/18",
    codeText: "text-rose-700 dark:text-rose-300",
    titleText: "text-slate-900 dark:text-rose-50",
    descText: "text-slate-600 dark:text-rose-100/75",
    statsBox:
      "bg-rose-500/[0.055] dark:bg-rose-950/45 border border-rose-500/12 dark:border-rose-400/15",
    statsLabel: "text-rose-900/60 dark:text-rose-200/65",
    statsValue: "text-rose-950 dark:text-rose-50",
    primaryBtn:
      "bg-rose-600 hover:bg-rose-700 text-white shadow-xs shadow-rose-600/15",
    secondaryBtn:
      "bg-white dark:bg-rose-950/50 border border-rose-500/25 hover:bg-rose-50 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-200",
    accentText: "text-rose-700 dark:text-rose-300",
    statusReadyText: "text-rose-700 dark:text-rose-300",
  },

  // Bahasa Indonesia — Sunset Orange (Literasi, Sastra & Bahasa Persatuan)
  bindo: {
    key: "bindo",
    label: "Oranye Literasi",
    cardSurface:
      "bg-gradient-to-br from-orange-50/90 via-white to-amber-50/40 dark:from-orange-950/38 dark:via-[#132c25] dark:to-orange-950/20 border border-orange-200/75 dark:border-orange-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(234,88,12,0.09)] hover:border-orange-300 dark:hover:border-orange-400/40",
    topBar: "bg-gradient-to-r from-orange-500 via-orange-500 to-amber-400",
    iconWrap:
      "bg-orange-500/12 dark:bg-orange-500/20 text-orange-700 dark:text-orange-300 border border-orange-500/18",
    codeText: "text-orange-700 dark:text-orange-300",
    titleText: "text-slate-900 dark:text-orange-50",
    descText: "text-slate-600 dark:text-orange-100/75",
    statsBox:
      "bg-orange-500/[0.055] dark:bg-orange-950/45 border border-orange-500/12 dark:border-orange-400/15",
    statsLabel: "text-orange-900/60 dark:text-orange-200/65",
    statsValue: "text-orange-950 dark:text-orange-50",
    primaryBtn:
      "bg-orange-600 hover:bg-orange-700 text-white shadow-xs shadow-orange-600/15",
    secondaryBtn:
      "bg-white dark:bg-orange-950/50 border border-orange-500/25 hover:bg-orange-50 dark:hover:bg-orange-900/50 text-orange-800 dark:text-orange-200",
    accentText: "text-orange-700 dark:text-orange-300",
    statusReadyText: "text-orange-700 dark:text-orange-300",
  },

  // Matematika — Royal Indigo (Logika, Presisi & Eksakta)
  matematika: {
    key: "matematika",
    label: "Indigo Presisi",
    cardSurface:
      "bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/45 dark:from-indigo-950/40 dark:via-[#132c25] dark:to-indigo-950/20 border border-indigo-200/75 dark:border-indigo-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(79,70,229,0.09)] hover:border-indigo-300 dark:hover:border-indigo-400/40",
    topBar: "bg-gradient-to-r from-indigo-500 via-blue-500 to-indigo-400",
    iconWrap:
      "bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/18",
    codeText: "text-indigo-700 dark:text-indigo-300",
    titleText: "text-slate-900 dark:text-indigo-50",
    descText: "text-slate-600 dark:text-indigo-100/75",
    statsBox:
      "bg-indigo-500/[0.055] dark:bg-indigo-950/45 border border-indigo-500/12 dark:border-indigo-400/15",
    statsLabel: "text-indigo-900/60 dark:text-indigo-200/65",
    statsValue: "text-indigo-950 dark:text-indigo-50",
    primaryBtn:
      "bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs shadow-indigo-600/15",
    secondaryBtn:
      "bg-white dark:bg-indigo-950/50 border border-indigo-500/25 hover:bg-indigo-50 dark:hover:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200",
    accentText: "text-indigo-700 dark:text-indigo-300",
    statusReadyText: "text-indigo-700 dark:text-indigo-300",
  },

  // Bahasa Daerah (Bahasa Jawa) — Heritage Batik Amber-Gold (Budaya & Kearifan Lokal)
  bjawa: {
    key: "bjawa",
    label: "Emas Batik Sogan",
    cardSurface:
      "bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/50 dark:from-amber-950/38 dark:via-[#132c25] dark:to-amber-950/20 border border-amber-300/65 dark:border-amber-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(180,83,9,0.09)] hover:border-amber-400 dark:hover:border-amber-400/40",
    topBar: "bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-400",
    iconWrap:
      "bg-amber-600/12 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-600/18",
    codeText: "text-amber-800 dark:text-amber-300",
    titleText: "text-slate-900 dark:text-amber-50",
    descText: "text-slate-600 dark:text-amber-100/75",
    statsBox:
      "bg-amber-500/[0.06] dark:bg-amber-950/45 border border-amber-600/12 dark:border-amber-400/15",
    statsLabel: "text-amber-900/65 dark:text-amber-200/65",
    statsValue: "text-amber-950 dark:text-amber-50",
    primaryBtn:
      "bg-amber-700 hover:bg-amber-800 text-white shadow-xs shadow-amber-700/15",
    secondaryBtn:
      "bg-white dark:bg-amber-950/50 border border-amber-600/25 hover:bg-amber-50 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200",
    accentText: "text-amber-800 dark:text-amber-300",
    statusReadyText: "text-amber-800 dark:text-amber-300",
  },

  // Bahasa Inggris — Cerulean Sky (Global & Komunikasi Internasional)
  binggris: {
    key: "binggris",
    label: "Biru Cakrawala Global",
    cardSurface:
      "bg-gradient-to-br from-sky-50/90 via-white to-cyan-50/45 dark:from-sky-950/38 dark:via-[#132c25] dark:to-sky-950/20 border border-sky-200/75 dark:border-sky-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(2,132,199,0.09)] hover:border-sky-300 dark:hover:border-sky-400/40",
    topBar: "bg-gradient-to-r from-sky-500 via-sky-500 to-cyan-400",
    iconWrap:
      "bg-sky-600/12 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/18",
    codeText: "text-sky-700 dark:text-sky-300",
    titleText: "text-slate-900 dark:text-sky-50",
    descText: "text-slate-600 dark:text-sky-100/75",
    statsBox:
      "bg-sky-500/[0.055] dark:bg-sky-950/45 border border-sky-500/12 dark:border-sky-400/15",
    statsLabel: "text-sky-900/60 dark:text-sky-200/65",
    statsValue: "text-sky-950 dark:text-sky-50",
    primaryBtn:
      "bg-sky-600 hover:bg-sky-700 text-white shadow-xs shadow-sky-600/15",
    secondaryBtn:
      "bg-white dark:bg-sky-950/50 border border-sky-500/25 hover:bg-sky-50 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200",
    accentText: "text-sky-700 dark:text-sky-300",
    statusReadyText: "text-sky-700 dark:text-sky-300",
  },

  // Pendidikan Lingkungan Hidup — Botanical Emerald (Alam & Ekologi)
  plh: {
    key: "plh",
    label: "Hijau Ekologi",
    cardSurface:
      "bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/45 dark:from-emerald-950/38 dark:via-[#132c25] dark:to-emerald-950/20 border border-emerald-200/75 dark:border-emerald-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(5,150,105,0.09)] hover:border-emerald-300 dark:hover:border-emerald-400/40",
    topBar: "bg-gradient-to-r from-emerald-500 via-emerald-500 to-teal-400",
    iconWrap:
      "bg-emerald-600/12 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/18",
    codeText: "text-emerald-700 dark:text-emerald-300",
    titleText: "text-slate-900 dark:text-emerald-50",
    descText: "text-slate-600 dark:text-emerald-100/75",
    statsBox:
      "bg-emerald-500/[0.055] dark:bg-emerald-950/45 border border-emerald-500/12 dark:border-emerald-400/15",
    statsLabel: "text-emerald-900/60 dark:text-emerald-200/65",
    statsValue: "text-emerald-950 dark:text-emerald-50",
    primaryBtn:
      "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs shadow-emerald-600/15",
    secondaryBtn:
      "bg-white dark:bg-emerald-950/50 border border-emerald-500/25 hover:bg-emerald-50 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200",
    accentText: "text-emerald-700 dark:text-emerald-300",
    statusReadyText: "text-emerald-700 dark:text-emerald-300",
  },

  // Koding dan Kecerdasan Artifisial — Tech Violet (Komputasi & AI Modern)
  kka: {
    key: "kka",
    label: "Violet Komputasi AI",
    cardSurface:
      "bg-gradient-to-br from-violet-50/90 via-white to-purple-50/45 dark:from-violet-950/38 dark:via-[#132c25] dark:to-violet-950/20 border border-violet-200/75 dark:border-violet-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(124,58,237,0.09)] hover:border-violet-300 dark:hover:border-violet-400/40",
    topBar: "bg-gradient-to-r from-violet-500 via-purple-500 to-violet-400",
    iconWrap:
      "bg-violet-600/12 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/18",
    codeText: "text-violet-700 dark:text-violet-300",
    titleText: "text-slate-900 dark:text-violet-50",
    descText: "text-slate-600 dark:text-violet-100/75",
    statsBox:
      "bg-violet-500/[0.055] dark:bg-violet-950/45 border border-violet-500/12 dark:border-violet-400/15",
    statsLabel: "text-violet-900/60 dark:text-violet-200/65",
    statsValue: "text-violet-950 dark:text-violet-50",
    primaryBtn:
      "bg-violet-600 hover:bg-violet-700 text-white shadow-xs shadow-violet-600/15",
    secondaryBtn:
      "bg-white dark:bg-violet-950/50 border border-violet-500/25 hover:bg-violet-50 dark:hover:bg-violet-900/50 text-violet-800 dark:text-violet-200",
    accentText: "text-violet-700 dark:text-violet-300",
    statusReadyText: "text-violet-700 dark:text-violet-300",
  },

  // Seni Rupa — Artistic Fuchsia (Kreativitas, Kanvas & Palet Warna)
  senirupa: {
    key: "senirupa",
    label: "Fuchsia Artistik",
    cardSurface:
      "bg-gradient-to-br from-fuchsia-50/90 via-white to-pink-50/50 dark:from-fuchsia-950/38 dark:via-[#132c25] dark:to-fuchsia-950/20 border border-fuchsia-200/75 dark:border-fuchsia-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(192,38,211,0.09)] hover:border-fuchsia-300 dark:hover:border-fuchsia-400/40",
    topBar: "bg-gradient-to-r from-fuchsia-500 via-pink-500 to-fuchsia-400",
    iconWrap:
      "bg-fuchsia-600/12 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/18",
    codeText: "text-fuchsia-700 dark:text-fuchsia-300",
    titleText: "text-slate-900 dark:text-fuchsia-50",
    descText: "text-slate-600 dark:text-fuchsia-100/75",
    statsBox:
      "bg-fuchsia-500/[0.055] dark:bg-fuchsia-950/45 border border-fuchsia-500/12 dark:border-fuchsia-400/15",
    statsLabel: "text-fuchsia-900/60 dark:text-fuchsia-200/65",
    statsValue: "text-fuchsia-950 dark:text-fuchsia-50",
    primaryBtn:
      "bg-fuchsia-600 hover:bg-fuchsia-700 text-white shadow-xs shadow-fuchsia-600/15",
    secondaryBtn:
      "bg-white dark:bg-fuchsia-950/50 border border-fuchsia-500/25 hover:bg-fuchsia-50 dark:hover:bg-fuchsia-900/50 text-fuchsia-800 dark:text-fuchsia-200",
    accentText: "text-fuchsia-700 dark:text-fuchsia-300",
    statusReadyText: "text-fuchsia-700 dark:text-fuchsia-300",
  },

  // IPAS / IPA / Sains — Deep Teal
  ipas: {
    key: "ipas",
    label: "Teal Sains",
    cardSurface:
      "bg-gradient-to-br from-teal-50/90 via-white to-cyan-50/40 dark:from-teal-950/38 dark:via-[#132c25] dark:to-teal-950/20 border border-teal-200/75 dark:border-teal-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(13,148,136,0.09)] hover:border-teal-300 dark:hover:border-teal-400/40",
    topBar: "bg-gradient-to-r from-teal-500 via-teal-500 to-cyan-400",
    iconWrap:
      "bg-teal-600/12 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/18",
    codeText: "text-teal-700 dark:text-teal-300",
    titleText: "text-slate-900 dark:text-teal-50",
    descText: "text-slate-600 dark:text-teal-100/75",
    statsBox:
      "bg-teal-500/[0.055] dark:bg-teal-950/45 border border-teal-500/12 dark:border-teal-400/15",
    statsLabel: "text-teal-900/60 dark:text-teal-200/65",
    statsValue: "text-teal-950 dark:text-teal-50",
    primaryBtn:
      "bg-teal-600 hover:bg-teal-700 text-white shadow-xs shadow-teal-600/15",
    secondaryBtn:
      "bg-white dark:bg-teal-950/50 border border-teal-500/25 hover:bg-teal-50 dark:hover:bg-teal-900/50 text-teal-800 dark:text-teal-200",
    accentText: "text-teal-700 dark:text-teal-300",
    statusReadyText: "text-teal-700 dark:text-teal-300",
  },

  // PJOK / Olahraga — Fresh Lime
  pjok: {
    key: "pjok",
    label: "Lime Kebugaran",
    cardSurface:
      "bg-gradient-to-br from-lime-50/90 via-white to-green-50/40 dark:from-lime-950/38 dark:via-[#132c25] dark:to-lime-950/20 border border-lime-300/70 dark:border-lime-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(101,163,13,0.09)] hover:border-lime-400 dark:hover:border-lime-400/40",
    topBar: "bg-gradient-to-r from-lime-500 via-lime-500 to-green-400",
    iconWrap:
      "bg-lime-600/12 dark:bg-lime-500/20 text-lime-700 dark:text-lime-300 border border-lime-600/18",
    codeText: "text-lime-700 dark:text-lime-300",
    titleText: "text-slate-900 dark:text-lime-50",
    descText: "text-slate-600 dark:text-lime-100/75",
    statsBox:
      "bg-lime-500/[0.06] dark:bg-lime-950/45 border border-lime-600/12 dark:border-lime-400/15",
    statsLabel: "text-lime-900/65 dark:text-lime-200/65",
    statsValue: "text-lime-950 dark:text-lime-50",
    primaryBtn:
      "bg-lime-600 hover:bg-lime-700 text-white shadow-xs shadow-lime-600/15",
    secondaryBtn:
      "bg-white dark:bg-lime-950/50 border border-lime-600/25 hover:bg-lime-50 dark:hover:bg-lime-900/50 text-lime-800 dark:text-lime-200",
    accentText: "text-lime-700 dark:text-lime-300",
    statusReadyText: "text-lime-700 dark:text-lime-300",
  },

  // PAI / Pendidikan Agama — Classic Green
  agama: {
    key: "agama",
    label: "Hijau Harmoni",
    cardSurface:
      "bg-gradient-to-br from-green-50/90 via-white to-emerald-50/40 dark:from-green-950/38 dark:via-[#132c25] dark:to-green-950/20 border border-green-200/75 dark:border-green-500/22 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(22,163,74,0.09)] hover:border-green-300 dark:hover:border-green-400/40",
    topBar: "bg-gradient-to-r from-green-500 via-green-500 to-emerald-400",
    iconWrap:
      "bg-green-600/12 dark:bg-green-500/20 text-green-700 dark:text-green-300 border border-green-500/18",
    codeText: "text-green-700 dark:text-green-300",
    titleText: "text-slate-900 dark:text-green-50",
    descText: "text-slate-600 dark:text-green-100/75",
    statsBox:
      "bg-green-500/[0.055] dark:bg-green-950/45 border border-green-500/12 dark:border-green-400/15",
    statsLabel: "text-green-900/60 dark:text-green-200/65",
    statsValue: "text-green-950 dark:text-green-50",
    primaryBtn:
      "bg-green-600 hover:bg-green-700 text-white shadow-xs shadow-green-600/15",
    secondaryBtn:
      "bg-white dark:bg-green-950/50 border border-green-500/25 hover:bg-green-50 dark:hover:bg-green-900/50 text-green-800 dark:text-green-200",
    accentText: "text-green-700 dark:text-green-300",
    statusReadyText: "text-green-700 dark:text-green-300",
  },

  // Fallback — Slate/Cyan modern
  default: {
    key: "default",
    label: "Slate Modern",
    cardSurface:
      "bg-gradient-to-br from-slate-50/90 via-white to-cyan-50/35 dark:from-slate-900/80 dark:via-[#132c25] dark:to-slate-950/80 border border-slate-200/80 dark:border-slate-700/55 shadow-[0_2px_12px_rgba(6,40,30,0.035)] hover:shadow-[0_8px_22px_rgba(8,145,178,0.09)] hover:border-slate-300 dark:hover:border-slate-600",
    topBar: "bg-gradient-to-r from-cyan-500 via-sky-500 to-teal-400",
    iconWrap:
      "bg-cyan-600/12 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/18",
    codeText: "text-cyan-700 dark:text-cyan-300",
    titleText: "text-slate-900 dark:text-slate-50",
    descText: "text-slate-600 dark:text-slate-300/80",
    statsBox:
      "bg-slate-900/[0.035] dark:bg-slate-950/50 border border-slate-500/12 dark:border-slate-600/28",
    statsLabel: "text-slate-600 dark:text-slate-300/70",
    statsValue: "text-slate-900 dark:text-slate-50",
    primaryBtn:
      "bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs shadow-cyan-600/15",
    secondaryBtn:
      "bg-white dark:bg-slate-900/60 border border-cyan-500/25 hover:bg-cyan-50 dark:hover:bg-slate-800 text-cyan-800 dark:text-cyan-200",
    accentText: "text-cyan-700 dark:text-cyan-300",
    statusReadyText: "text-cyan-700 dark:text-cyan-300",
  },
};

export function getSubjectTheme(subjectName: string, subjectCode?: string): SubjectTheme {
  const text = `${subjectName || ""} ${subjectCode || ""}`.toLowerCase();

  if (text.includes("pancasila") || text.includes("kewarganegaraan") || /\bpkn\b|\bppkn\b/.test(text)) {
    return SUBJECT_THEMES.pkn;
  }
  if (text.includes("bahasa indonesia") || /\bbind\b|\bbindo\b/.test(text)) {
    return SUBJECT_THEMES.bindo;
  }
  if (text.includes("matematika") || /\bmtk\b/.test(text)) {
    return SUBJECT_THEMES.matematika;
  }
  if (text.includes("jawa") || text.includes("bahasa daerah") || /\bbd-|\bbjawa\b/.test(text)) {
    return SUBJECT_THEMES.bjawa;
  }
  if (text.includes("inggris") || text.includes("english") || /\bbing\b/.test(text)) {
    return SUBJECT_THEMES.binggris;
  }
  if (text.includes("lingkungan") || /\bplh\b/.test(text)) {
    return SUBJECT_THEMES.plh;
  }
  if (text.includes("koding") || text.includes("artifisial") || text.includes("informatika") || /\bkka\b/.test(text)) {
    return SUBJECT_THEMES.kka;
  }
  if (text.includes("seni") || text.includes("sbdb") || text.includes("sbdp") || /\bsr-/.test(text)) {
    return SUBJECT_THEMES.senirupa;
  }
  if (text.includes("ipas") || text.includes("ilmu pengetahuan") || /\bipa\b|\bips\b/.test(text)) {
    return SUBJECT_THEMES.ipas;
  }
  if (text.includes("pjok") || text.includes("olahraga") || text.includes("jasmani")) {
    return SUBJECT_THEMES.pjok;
  }
  if (text.includes("agama") || /\bpai\b|\bpabp\b/.test(text)) {
    return SUBJECT_THEMES.agama;
  }

  return SUBJECT_THEMES.default;
}

/**
 * Menghapus teks nama penyusun soal (mis. "(Penyusun: ...)") dari deskripsi mata pelajaran.
 */
export function stripAuthorFromDescription(deskripsi: string): string {
  if (!deskripsi) return "";
  const cleaned = deskripsi
    .replace(/\s*\(?\s*Penyusun\s*:[^)]*\)?\.?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
}

export function isMatematikaSubject(subject: Pick<SubjectConfig, "id" | "nama" | "kode">): boolean {
  const id = (subject.id || "").toLowerCase();
  const nama = (subject.nama || "").toLowerCase();
  const kode = (subject.kode || "").toLowerCase();
  return id === "subj-mtk-v" || nama.includes("matematika") || kode.startsWith("mtk");
}

/**
 * Membersihkan nama penyusun dari daftar mapel, dan jika snapshot berasal dari versi lama
 * (sebelum pembaruan penghapusan penyusun), sekaligus menyesuaikan KKM Matematika 75 -> 70.
 */
export function sanitizeSubjectList(subjects: SubjectConfig[]): SubjectConfig[] {
  const isLegacySnapshot = subjects.some((s) => /penyusun\s*:/i.test(s.deskripsi || ""));
  return subjects.map((s) => {
    const cleanedDesc = stripAuthorFromDescription(s.deskripsi || "");
    const nextKktp =
      isLegacySnapshot && isMatematikaSubject(s) && Number(s.kktp) === 75
        ? 70
        : s.kktp;
    return {
      ...s,
      deskripsi: cleanedDesc,
      kktp: nextKktp,
    };
  });
}
