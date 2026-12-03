import { AppDataState } from "../types/cbt";
import { PKN_EXAM_QUESTIONS, PKN_PRACTICE_QUESTIONS } from "./subjects/pkn";
import { BINDO_EXAM_QUESTIONS, BINDO_PRACTICE_QUESTIONS } from "./subjects/bindo";
import { MATEMATIKA_EXAM_QUESTIONS, MATEMATIKA_PRACTICE_QUESTIONS } from "./subjects/matematika";
import { BJAWA_EXAM_QUESTIONS, BJAWA_PRACTICE_QUESTIONS } from "./subjects/bahasaJawa";
import { BINGGRIS_EXAM_QUESTIONS, BINGGRIS_PRACTICE_QUESTIONS } from "./subjects/binggris";
import { PLH_EXAM_QUESTIONS, PLH_PRACTICE_QUESTIONS } from "./subjects/plh";
import { KKA_EXAM_QUESTIONS, KKA_PRACTICE_QUESTIONS } from "./subjects/kka";
import { SENIRUPA_EXAM_QUESTIONS, SENIRUPA_PRACTICE_QUESTIONS } from "./subjects/senirupa";
import {
  BINGGRIS_VI_EXAM_QUESTIONS,
  BINGGRIS_VI_PRACTICE_QUESTIONS,
} from "./subjects/binggrisKelas6";
import { KKA_VI_EXAM_QUESTIONS, KKA_VI_PRACTICE_QUESTIONS } from "./subjects/kkaKelas6";
import { buildAllDefaultRemedialQuestions } from "../utils/remedial";

export const DEFAULT_APP_DATA: AppDataState = {
  settings: {
    judulAplikasi: "Asesmen Sumatif Akhir Semester Ganjil",
    ukuranFontJudul: 28,
    namaSekolah: "SD Negeri Pesanggrahan 01 Batu",
    tahunAjaran: "Tahun Pelajaran 2026/2027 · Kelas V & VI",
    logoUrl: "",
    passwordAdmin: "admin123",
    passwordGuru: "guru123",
    tampilkanNilaiKeSiswa: true,
    googleSheetsWebhookUrl: "",
    googleSheetsAutoSend: true,
    subjudulLogin: "Sistem Evaluasi Digital",
    deskripsiLogin:
      "Platform ujian berbasis komputer dengan verifikasi token per mata pelajaran, penilaian otomatis empat tipe soal termasuk evaluasi uraian berbasis AI, serta pemetaan ketuntasan Tujuan Pembelajaran (TP).",
    judulKartuLogin: "Masuk ke Portal Ujian",
    subjudulKartuLogin:
      "Pilih peran Anda untuk melanjutkan ke halaman asesmen atau manajemen ujian.",
    teksFooterLogin: "Data tersimpan lokal di browser Anda",
    labelPortalSiswa: "PORTAL PESERTA",
    deskripsiPortalSiswa:
      "Pilih mata pelajaran aktif di bawah, lalu masukkan Token Ujian yang diberikan oleh Pengawas atau Guru sebelum mulai mengerjakan.",
    judulDaftarUjian: "Daftar Ujian CBT Aktif",
    judulRiwayatHasil: "Riwayat & Analisis Tujuan Pembelajaran",
    labelLatihanMandiri: "TUGAS TERBUKA · Tanpa Token Ujian · Total Nilai 100",
    judulLatihanMandiri: "Tugas Mata Pelajaran & Pembahasan",
    deskripsiLatihanMandiri:
      "Kerjakan tugas mata pelajaran yang selaras dengan kisi-kisi dan Tujuan Pembelajaran (TP). Setiap paket tugas memiliki penskoran total 100 yang otomatis terhubung ke Nilai Rapor.",
    labelLaporanHasil: "Laporan Hasil Asesmen",
    deskripsiPanelAdmin:
      "Kelola token mata pelajaran, susun bank soal beserta Tujuan Pembelajaran (TP), pantau Nilai Rapor, dan tinjau hasil penilaian otomatis berbasis AI.",
    aksesMenuRemidial: false,
    aksesMenuTugas: false,
  },
  subjects: [
    {
      id: "subj-pkn-v",
      nama: "Pendidikan Pancasila dan Kewarganegaraan",
      kode: "PKN-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "PKN2026",
      aktif: true,
    },
    {
      id: "subj-bindo-v",
      nama: "Bahasa Indonesia",
      kode: "BIND-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "BIND26",
      aktif: true,
    },
    {
      id: "subj-mtk-v",
      nama: "Matematika",
      kode: "MTK-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 25 butir soal: 10 PG, 5 PG Kompleks, 5 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 70,
      token: "MTK2026",
      aktif: true,
    },
    {
      id: "subj-bd-v",
      nama: "Bahasa Daerah (Bahasa Jawa)",
      kode: "BD-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "BD2026",
      aktif: true,
    },
    {
      id: "subj-binggris-v",
      nama: "Bahasa Inggris",
      kode: "BING-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "BING26",
      aktif: true,
    },
    {
      id: "subj-plh-v",
      nama: "Pendidikan Lingkungan Hidup",
      kode: "PLH-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "PLH2026",
      aktif: true,
    },
    {
      id: "subj-kka-v",
      nama: "Koding dan Kecerdasan Artifisial",
      kode: "KKA-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "KKA2026",
      aktif: true,
    },
    {
      id: "subj-senirupa-v",
      nama: "Seni Rupa",
      kode: "SR-V",
      kelas: "Kelas V",
      deskripsi:
        "Kelas V · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "SR2026",
      aktif: true,
    },
    {
      id: "subj-binggris-vi",
      nama: "Bahasa Inggris",
      kode: "BING-VI",
      kelas: "Kelas VI",
      deskripsi:
        "Kelas VI · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "BING6",
      aktif: true,
    },
    {
      id: "subj-kka-vi",
      nama: "Koding dan Kecerdasan Artifisial",
      kode: "KKA-VI",
      kelas: "Kelas VI",
      deskripsi:
        "Kelas VI · 35 butir soal: 10 PG, 10 PG Kompleks, 10 Isian Singkat, dan 5 Uraian.",
      durasiMenit: 90,
      kktp: 75,
      token: "KKA626",
      aktif: true,
    },
  ],
  students: [
    { id: "stu-v-1", nama: "Adena Sasikirana Arundati", kelas: "Kelas V", noAbsen: 1, jenisKelamin: "P" },
    { id: "stu-v-2", nama: "Akmal Hafid Muzakki", kelas: "Kelas V", noAbsen: 2, jenisKelamin: "L" },
    { id: "stu-v-3", nama: "Al Kahfi Ramadhani Putrahayu Suwekyo", kelas: "Kelas V", noAbsen: 3, jenisKelamin: "L" },
    { id: "stu-v-4", nama: "Ardhana Reswari Prajna Mulya", kelas: "Kelas V", noAbsen: 4, jenisKelamin: "P" },
    { id: "stu-v-5", nama: "Azahra Nur Almayra", kelas: "Kelas V", noAbsen: 5, jenisKelamin: "P" },
    { id: "stu-v-6", nama: "Cahaya Najwa Ali Achmad", kelas: "Kelas V", noAbsen: 6, jenisKelamin: "P" },
    { id: "stu-v-7", nama: "Daqueenza Aurora Wardani", kelas: "Kelas V", noAbsen: 7, jenisKelamin: "P" },
    { id: "stu-v-8", nama: "Depa Puja Lestari", kelas: "Kelas V", noAbsen: 8, jenisKelamin: "P" },
    { id: "stu-v-9", nama: "Given Julio Romadhon", kelas: "Kelas V", noAbsen: 9, jenisKelamin: "L" },
    { id: "stu-v-10", nama: "Inara Ayudia Deshasi", kelas: "Kelas V", noAbsen: 10, jenisKelamin: "P" },
    { id: "stu-v-11", nama: "Lathiesya Thalita Kartika Ekapaksi", kelas: "Kelas V", noAbsen: 11, jenisKelamin: "P" },
    { id: "stu-v-12", nama: "Bachtiar Azizi Dzilul Haq", kelas: "Kelas V", noAbsen: 12, jenisKelamin: "L" },
    { id: "stu-vi-1", nama: "Adellia Meysha Rahayu", kelas: "Kelas VI", noAbsen: 1, jenisKelamin: "P" },
    { id: "stu-vi-2", nama: "Ailsya Syifa Natania", kelas: "Kelas VI", noAbsen: 2, jenisKelamin: "P" },
    { id: "stu-vi-3", nama: "Aldaffa Abrizam Farendra", kelas: "Kelas VI", noAbsen: 3, jenisKelamin: "L" },
    { id: "stu-vi-4", nama: "Annisa Emilya Sari", kelas: "Kelas VI", noAbsen: 4, jenisKelamin: "P" },
    { id: "stu-vi-5", nama: "Arzeti Fanela Sumartono", kelas: "Kelas VI", noAbsen: 5, jenisKelamin: "P" },
    { id: "stu-vi-6", nama: "Audrey Tsabhitah Ardioveisa", kelas: "Kelas VI", noAbsen: 6, jenisKelamin: "L" },
    { id: "stu-vi-7", nama: "Fariza Nur Aini", kelas: "Kelas VI", noAbsen: 7, jenisKelamin: "P" },
    { id: "stu-vi-8", nama: "Hafidz Reyhan Alfarizqi", kelas: "Kelas VI", noAbsen: 8, jenisKelamin: "L" },
    { id: "stu-vi-9", nama: "Kafka Verdian Pratama", kelas: "Kelas VI", noAbsen: 9, jenisKelamin: "L" },
    { id: "stu-vi-10", nama: "Miftahul Huda Alawi", kelas: "Kelas VI", noAbsen: 10, jenisKelamin: "L" },
    { id: "stu-vi-11", nama: "Mikayla Risvha Ayesa", kelas: "Kelas VI", noAbsen: 11, jenisKelamin: "P" },
    { id: "stu-vi-12", nama: "Mohammad Izzudien Aibak Rizqisy S", kelas: "Kelas VI", noAbsen: 12, jenisKelamin: "L" },
    { id: "stu-vi-13", nama: "Muhamad Ramdan Alfarizi", kelas: "Kelas VI", noAbsen: 13, jenisKelamin: "L" },
    { id: "stu-vi-14", nama: "Muhammad Ananda Rasya Kurniawan", kelas: "Kelas VI", noAbsen: 14, jenisKelamin: "L" },
    { id: "stu-vi-15", nama: "Muhammad Zuansyah", kelas: "Kelas VI", noAbsen: 15, jenisKelamin: "L" },
    { id: "stu-vi-16", nama: "Nathan Valentino", kelas: "Kelas VI", noAbsen: 16, jenisKelamin: "L" },
    { id: "stu-vi-17", nama: "Rheysha Putri Ardellya Ardiyanti", kelas: "Kelas VI", noAbsen: 17, jenisKelamin: "P" },
    { id: "stu-vi-18", nama: "Rifka Khoirun Nisa", kelas: "Kelas VI", noAbsen: 18, jenisKelamin: "P" },
    { id: "stu-vi-19", nama: "Rifqi Bahtiar Sulianto", kelas: "Kelas VI", noAbsen: 19, jenisKelamin: "L" },
    { id: "stu-vi-20", nama: "Shakila Thalita Nayla Isworo", kelas: "Kelas VI", noAbsen: 20, jenisKelamin: "P" },
    { id: "stu-vi-21", nama: "Sirenita Arzia Rahmadani", kelas: "Kelas VI", noAbsen: 21, jenisKelamin: "P" },
    { id: "stu-vi-22", nama: "Thalita Fitri Rahmawati", kelas: "Kelas VI", noAbsen: 22, jenisKelamin: "P" },
  ],
  questions: [
    ...PKN_EXAM_QUESTIONS,
    ...BINDO_EXAM_QUESTIONS,
    ...MATEMATIKA_EXAM_QUESTIONS,
    ...BJAWA_EXAM_QUESTIONS,
    ...BINGGRIS_EXAM_QUESTIONS,
    ...PLH_EXAM_QUESTIONS,
    ...KKA_EXAM_QUESTIONS,
    ...SENIRUPA_EXAM_QUESTIONS,
    ...BINGGRIS_VI_EXAM_QUESTIONS,
    ...KKA_VI_EXAM_QUESTIONS,
  ].map((q) => ({ ...q, kelas: q.kelas || "Kelas V" })),
  practiceQuestions: [
    ...PKN_PRACTICE_QUESTIONS,
    ...BINDO_PRACTICE_QUESTIONS,
    ...MATEMATIKA_PRACTICE_QUESTIONS,
    ...BJAWA_PRACTICE_QUESTIONS,
    ...BINGGRIS_PRACTICE_QUESTIONS,
    ...PLH_PRACTICE_QUESTIONS,
    ...KKA_PRACTICE_QUESTIONS,
    ...SENIRUPA_PRACTICE_QUESTIONS,
    ...BINGGRIS_VI_PRACTICE_QUESTIONS,
    ...KKA_VI_PRACTICE_QUESTIONS,
  ].map((q) => ({ ...q, kelas: q.kelas || "Kelas V" })),
  remedialQuestions: [],
  submissions: [],
  taskSubmissions: [],
};

DEFAULT_APP_DATA.remedialQuestions = buildAllDefaultRemedialQuestions(
  DEFAULT_APP_DATA.subjects,
  DEFAULT_APP_DATA.questions,
  DEFAULT_APP_DATA.practiceQuestions
);
