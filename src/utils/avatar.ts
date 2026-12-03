import avatarSiswaCowok from "../assets/images/avatar_siswa_cowok.png";
import avatarSiswaCewek from "../assets/images/avatar_siswa_cewek.png";
import avatarGuru from "../assets/images/avatar_guru.png";
import avatarAdmin from "../assets/images/avatar_admin.png";
import { StudentGender, UserRole } from "../types/cbt";

export const AVATAR_ASSETS = {
  siswaCowok: avatarSiswaCowok,
  siswaCewek: avatarSiswaCewek,
  guru: avatarGuru,
  admin: avatarAdmin,
} as const;

const MALE_NAME_TOKENS = new Set([
  "akmal",
  "hafid",
  "hafidz",
  "muzakki",
  "kahfi",
  "ramadhani",
  "putra",
  "putrahayu",
  "given",
  "julio",
  "romadhon",
  "bachtiar",
  "bahtiar",
  "azizi",
  "aldaffa",
  "daffa",
  "abrizam",
  "farendra",
  "reyhan",
  "alfarizqi",
  "alfarizi",
  "kafka",
  "verdian",
  "pratama",
  "miftahul",
  "huda",
  "alawi",
  "mohammad",
  "muhamad",
  "muhammad",
  "mochammad",
  "mochamad",
  "ahmad",
  "achmad",
  "izzudien",
  "aibak",
  "rasya",
  "kurniawan",
  "zuansyah",
  "nathan",
  "valentino",
  "rifqi",
  "sulianto",
  "budi",
  "andi",
  "dimas",
  "rizky",
  "rizki",
  "fajar",
  "bagas",
  "farhan",
  "galih",
  "hendra",
  "ilham",
  "kevin",
  "maulana",
  "pandu",
  "rafi",
  "rakha",
  "satria",
  "taufik",
  "wahyu",
  "yoga",
  "yusuf",
  "zaki",
  "aditya",
  "arya",
  "bayu",
  "bima",
  "dewa",
  "eko",
  "gilang",
  "haikal",
  "iqbal",
  "joko",
  "luthfi",
  "naufal",
  "radit",
  "rendi",
  "reza",
  "tegar",
  "ramdan",
  "rizal",
  "fadhil",
  "fariz",
  "fadli",
  "arif",
  "agus",
  "doni",
  "fikri",
  "imam",
  "irfan",
  "ivan",
  "krisna",
  "malik",
  "nizam",
  "okky",
  "panji",
  "qomar",
  "rafly",
  "rangga",
  "rayhan",
  "ridho",
  "rio",
  "ryan",
  "sandi",
  "syahrul",
  "toni",
  "umar",
  "vino",
  "wildan",
  "yuda",
  "zaidan",
  "audrey",
]);

const FEMALE_NAME_TOKENS = new Set([
  "adena",
  "sasikirana",
  "arundati",
  "ardhana",
  "reswari",
  "prajna",
  "azahra",
  "zahra",
  "almayra",
  "cahaya",
  "najwa",
  "daqueenza",
  "queenza",
  "aurora",
  "wardani",
  "depa",
  "puja",
  "lestari",
  "inara",
  "ayudia",
  "lathiesya",
  "thalita",
  "kartika",
  "adellia",
  "meysha",
  "rahayu",
  "ailsya",
  "syifa",
  "natania",
  "annisa",
  "anisa",
  "emilya",
  "sari",
  "arzeti",
  "fanela",
  "tsabhitah",
  "fariza",
  "nur",
  "aini",
  "mikayla",
  "risvha",
  "ayesa",
  "rheysha",
  "putri",
  "ardellya",
  "ardiyanti",
  "rifka",
  "khoirun",
  "nisa",
  "shakila",
  "nayla",
  "sirenita",
  "arzia",
  "fitri",
  "rahmawati",
  "siti",
  "ayu",
  "dewi",
  "indah",
  "maya",
  "nadia",
  "rahma",
  "ratna",
  "shinta",
  "tiara",
  "wulan",
  "aulia",
  "bunga",
  "citra",
  "dina",
  "elsa",
  "gita",
  "hana",
  "intan",
  "jasmine",
  "kayla",
  "laras",
  "melati",
  "nabila",
  "olivia",
  "rina",
  "salma",
  "tania",
  "ulfa",
  "vina",
  "yuni",
  "aisyah",
  "amanda",
  "angel",
  "bella",
  "cantika",
  "devi",
  "dinda",
  "eka",
  "fanny",
  "fira",
  "ghina",
  "hesti",
  "ika",
  "jelita",
  "keysha",
  "kirana",
  "laila",
  "marsha",
  "mutiara",
  "naura",
  "novita",
  "puspa",
  "rara",
  "salsa",
  "salsabila",
  "sekar",
  "tasya",
  "vania",
  "yasmin",
  "zaskia",
]);

export function normalizeStudentGender(value: unknown): StudentGender | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toUpperCase();
  if (v === "L" || v === "LAKI-LAKI" || v === "COWOK" || v === "M" || v === "MALE") {
    return "L";
  }
  if (v === "P" || v === "PEREMPUAN" || v === "CEWEK" || v === "F" || v === "FEMALE") {
    return "P";
  }
  return undefined;
}

export function inferStudentGender(
  nama: string,
  explicitGender?: StudentGender
): StudentGender {
  const normalized = normalizeStudentGender(explicitGender);
  if (normalized) return normalized;

  const tokens = nama
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  // Prioritaskan kecocokan kata nama depan / tengah sebelum nama keluarga
  let maleScore = 0;
  let femaleScore = 0;
  tokens.forEach((tok, idx) => {
    const weight = idx === 0 ? 3 : idx === 1 ? 2 : 1;
    if (MALE_NAME_TOKENS.has(tok)) maleScore += weight;
    if (FEMALE_NAME_TOKENS.has(tok)) femaleScore += weight;
  });

  if (femaleScore > maleScore) return "P";
  if (maleScore > femaleScore) return "L";

  // Heuristik akhiran nama Indonesia jika belum dikenali
  const first = tokens[0] || "";
  if (/(a|i|ty|ie|ey|een|yah|nah|rah|sha|lla)$/i.test(first)) {
    return "P";
  }
  return "L";
}

export function getRoleAvatarSrc(options: {
  role: UserRole;
  name?: string;
  jenisKelamin?: StudentGender;
}): string {
  if (options.role === UserRole.ADMIN) return AVATAR_ASSETS.admin;
  if (options.role === UserRole.GURU) return AVATAR_ASSETS.guru;
  const gender = inferStudentGender(options.name || "", options.jenisKelamin);
  return gender === "P" ? AVATAR_ASSETS.siswaCewek : AVATAR_ASSETS.siswaCowok;
}

export function getGenderLabel(gender: StudentGender): string {
  return gender === "P" ? "Perempuan" : "Laki-laki";
}
