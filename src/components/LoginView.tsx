import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Settings,
  Sun,
} from "lucide-react";
import { ActiveSession, AppSettings, StudentRecord, UserRole } from "../types/cbt";
import { normalizeKelas, STANDARD_CLASSES } from "../utils/classAccess";
import { getTitleFontClass } from "../utils/titleTypography";
import { sha256Hex } from "../utils/hash";
import { inferStudentGender } from "../utils/avatar";
import { SchoolLogo } from "./SchoolLogo";
import { UserAvatar } from "./UserAvatar";

interface LoginViewProps {
  settings: AppSettings;
  students: StudentRecord[];
  subjectCount: number;
  questionCount: number;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onLogin: (session: ActiveSession) => void;
}

export function LoginView({
  settings,
  students,
  subjectCount,
  questionCount,
  theme,
  onToggleTheme,
  onLogin,
}: LoginViewProps) {
  const [role, setRole] = useState<UserRole>(UserRole.SISWA);

  // Student 3-field form
  const [namaSiswa, setNamaSiswa] = useState("");
  const [kelas, setKelas] = useState("");
  const [noAbsen, setNoAbsen] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Guru / Admin password
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [dropdownClassFilter, setDropdownClassFilter] = useState<string>("SEMUA");

  const availableClasses = useMemo(() => {
    const set = new Set<string>(STANDARD_CLASSES);
    students.forEach((s) => {
      if (s.kelas.trim()) set.add(normalizeKelas(s.kelas));
    });
    return Array.from(set).sort();
  }, [students]);

  const effectiveClassFilter = kelas ? normalizeKelas(kelas) : dropdownClassFilter;

  const filteredStudents = useMemo(() => {
    const q = namaSiswa.trim().toLowerCase();
    const qNorm = q ? normalizeKelas(q).toLowerCase() : "";

    return students
      .filter((s) => {
        const stuKelas = normalizeKelas(s.kelas);
        if (effectiveClassFilter !== "SEMUA" && stuKelas !== effectiveClassFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.nama.toLowerCase().includes(q) ||
          stuKelas.toLowerCase().includes(q) ||
          (qNorm !== q && stuKelas.toLowerCase() === qNorm) ||
          String(s.noAbsen) === q
        );
      })
      .sort((a, b) => a.kelas.localeCompare(b.kelas) || a.noAbsen - b.noAbsen);
  }, [namaSiswa, students, effectiveClassFilter]);

  const handleSelectStudent = (student: StudentRecord) => {
    setNamaSiswa(student.nama);
    setKelas(student.kelas);
    setNoAbsen(String(student.noAbsen));
    setShowSuggestions(false);
    setErrorMsg("");
  };

  const handleRoleSwitch = (nextRole: UserRole) => {
    setRole(nextRole);
    setErrorMsg("");
    setPassword("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (role === UserRole.SISWA) {
      const cleanName = namaSiswa.trim();
      const cleanClass = normalizeKelas(kelas.trim());
      const parsedAbsen = Number(noAbsen);

      if (!cleanName) {
        setErrorMsg("Silakan masukkan atau pilih Nama Siswa terlebih dahulu.");
        return;
      }
      if (!kelas.trim()) {
        setErrorMsg("Silakan pilih Kelas Anda.");
        return;
      }
      if (!Number.isFinite(parsedAbsen) || parsedAbsen < 1) {
        setErrorMsg("Nomor Absen harus berupa angka minimal 1.");
        return;
      }

      const matched = students.find(
        (s) =>
          s.nama.toLowerCase() === cleanName.toLowerCase() &&
          normalizeKelas(s.kelas).toLowerCase() === cleanClass.toLowerCase()
      );

      onLogin({
        role: UserRole.SISWA,
        displayName: cleanName,
        student: {
          id: matched?.id || `stu-custom-${cleanName.toLowerCase().replace(/\s+/g, "-")}-${cleanClass}-${parsedAbsen}`,
          nama: cleanName,
          kelas: cleanClass,
          noAbsen: parsedAbsen,
          jenisKelamin: inferStudentGender(cleanName, matched?.jenisKelamin),
        },
      });
      return;
    }

    if (role === UserRole.GURU) {
      const enteredHash = sha256Hex(password);
      const matchesGuru =
        password === settings.passwordGuru ||
        (Boolean(settings.passwordGuruHash) && enteredHash === settings.passwordGuruHash);
      const matchesAdmin =
        password === settings.passwordAdmin ||
        (Boolean(settings.passwordAdminHash) && enteredHash === settings.passwordAdminHash);
      if (!matchesGuru && !matchesAdmin) {
        setErrorMsg("Kata sandi Guru tidak sesuai. Silakan periksa kembali.");
        return;
      }
      onLogin({
        role: UserRole.GURU,
        displayName: "Guru Pengampu",
      });
      return;
    }

    if (role === UserRole.ADMIN) {
      const enteredHash = sha256Hex(password);
      const matchesAdmin =
        password === settings.passwordAdmin ||
        (Boolean(settings.passwordAdminHash) && enteredHash === settings.passwordAdminHash);
      if (!matchesAdmin) {
        setErrorMsg("Kata sandi Admin tidak sesuai. Silakan periksa kembali.");
        return;
      }
      onLogin({
        role: UserRole.ADMIN,
        displayName: "Administrator Sistem",
      });
    }
  };

  return (
    <div className="min-h-screen emerald-ambient-canvas flex flex-col justify-between">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onToggleTheme}
          className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl liquid-glass text-emerald-800 dark:text-emerald-100 hover:bg-emerald-500/10 flex items-center justify-center cursor-pointer"
          title={theme === "dark" ? "Aktifkan Mode Terang" : "Aktifkan Mode Gelap"}
          aria-label="Ubah tema tampilan"
        >
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <button
          type="button"
          onClick={() => handleRoleSwitch(UserRole.ADMIN)}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Settings size={16} />
          <span>Pengaturan Admin</span>
        </button>
      </header>

      {/* Main Split Container */}
      <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 md:py-10 flex-1 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Institutional Emerald Panel */}
          <section className="lg:col-span-6 emerald-hero-surface rounded-3xl p-7 md:p-10 text-white flex flex-col justify-between">
            <div className="space-y-6">
              <div className="text-xs font-medium tracking-wide text-emerald-200">
                {settings.tahunAjaran} · {settings.subjudulLogin || "Sistem Evaluasi Digital"}
              </div>

              <div className="flex items-start gap-4">
                <SchoolLogo logoUrl={settings.logoUrl} schoolName={settings.namaSekolah} size="lg" />
                <div className="min-w-0">
                  <h1
                    className={`${getTitleFontClass(
                      settings.ukuranFontJudul,
                      "hero"
                    )} font-extrabold tracking-tight text-balance`}
                  >
                    {settings.judulAplikasi}
                  </h1>
                  <p className="mt-1.5 text-sm text-emerald-100/90 font-medium">
                    {settings.namaSekolah}
                  </p>
                </div>
              </div>

              <p className="text-sm md:text-base text-emerald-50/85 leading-relaxed max-w-xl">
                {settings.deskripsiLogin ||
                  "Platform ujian berbasis komputer dengan verifikasi token per mata pelajaran, penilaian otomatis empat tipe soal termasuk evaluasi uraian berbasis AI, serta pemetaan ketuntasan Tujuan Pembelajaran (TP)."}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
                  <div className="flex items-center gap-2 text-emerald-200 text-xs font-semibold">
                    <BookOpenCheck size={16} />
                    <span>4 Tipe Soal Terpadu</span>
                  </div>
                  <p className="mt-1.5 text-xs text-emerald-50/80 leading-relaxed">
                    Pilihan Ganda, PG Kompleks, Isian Singkat, dan Uraian dengan rubrik AI.
                  </p>
                </div>

                <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
                  <div className="flex items-center gap-2 text-emerald-200 text-xs font-semibold">
                    <CheckCircle2 size={16} />
                    <span>Analisis Capaian TP</span>
                  </div>
                  <p className="mt-1.5 text-xs text-emerald-50/80 leading-relaxed">
                    Hasil langsung dikelompokkan ke TP Tercapai dan TP Perlu Bimbingan.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-emerald-200/80">Mata Pelajaran</div>
                <div className="mt-0.5 text-xl font-bold font-mono-tabular">{subjectCount}</div>
              </div>
              <div>
                <div className="text-xs text-emerald-200/80">Bank Soal Aktif</div>
                <div className="mt-0.5 text-xl font-bold font-mono-tabular">{questionCount}</div>
              </div>
              <div>
                <div className="text-xs text-emerald-200/80">Peserta Terdaftar</div>
                <div className="mt-0.5 text-xl font-bold font-mono-tabular">{students.length}</div>
              </div>
            </div>
          </section>

          {/* Right Telegram-Style Minimalist Login Card */}
          <section className="lg:col-span-6 liquid-glass-strong rounded-3xl p-6 sm:p-8 md:p-9 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
                {settings.judulKartuLogin || "Masuk ke Portal Ujian"}
              </h2>
              <p className="mt-1 text-sm text-emerald-800/75 dark:text-emerald-200/75">
                {settings.subjudulKartuLogin ||
                  "Pilih peran Anda untuk melanjutkan ke halaman asesmen atau manajemen ujian."}
              </p>
            </div>

            {/* Role Selector Tab Pill */}
            <div
              className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#eaf3ef] dark:bg-[#0d221c] border border-emerald-900/10 dark:border-white/10 mb-6"
              role="tablist"
              aria-label="Pilih Peran Pengguna"
            >
              {[
                { id: UserRole.SISWA, label: "Siswa" },
                { id: UserRole.GURU, label: "Guru" },
                { id: UserRole.ADMIN, label: "Admin" },
              ].map((tab) => {
                const active = role === tab.id;
                const matchedStu =
                  tab.id === UserRole.SISWA && namaSiswa.trim()
                    ? students.find(
                        (s) => s.nama.toLowerCase() === namaSiswa.trim().toLowerCase()
                      )
                    : undefined;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleRoleSwitch(tab.id)}
                    className={`min-h-[44px] py-2 px-3 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-2 ${
                      active
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-emerald-900/75 dark:text-emerald-100/75 hover:bg-white/60 dark:hover:bg-white/5 hover:text-emerald-950 dark:hover:text-white"
                    }`}
                  >
                    <UserAvatar
                      role={tab.id}
                      name={tab.id === UserRole.SISWA ? namaSiswa : tab.label}
                      jenisKelamin={matchedStu?.jenisKelamin}
                      size="xs"
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {role === UserRole.SISWA ? (
                <>
                  {/* Input 1: Nama Siswa dengan Autocomplete */}
                  <div className="relative">
                    <label
                      htmlFor="login-nama-siswa"
                      className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100 mb-1.5"
                    >
                      Nama Siswa
                    </label>
                    <input
                      id="login-nama-siswa"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={namaSiswa}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                      onChange={(e) => {
                        setNamaSiswa(e.target.value);
                        setShowSuggestions(true);
                      }}
                      placeholder="Ketik atau pilih nama Anda..."
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-emerald-950 dark:text-emerald-50 placeholder:text-emerald-800/45 dark:placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-sm"
                    />

                    {showSuggestions && (
                      <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl tg-popover overflow-hidden">
                        <div className="px-3.5 py-2.5 border-b border-emerald-900/8 dark:border-white/8 bg-[#f4f9f6] dark:bg-[#0d221c] flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                            Pilih Nama ({filteredStudents.length})
                          </span>
                          <div className="flex items-center gap-1">
                            {["SEMUA", ...availableClasses].map((clsOption) => {
                              const isActive = effectiveClassFilter === clsOption;
                              const label = clsOption === "SEMUA" ? "Semua" : clsOption;
                              return (
                                <button
                                  key={clsOption}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setDropdownClassFilter(clsOption);
                                    if (clsOption === "SEMUA") {
                                      setKelas("");
                                    } else {
                                      setKelas(clsOption);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                    isActive
                                      ? "bg-emerald-600 text-white"
                                      : "bg-white dark:bg-[#153129] text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/12"
                                  }`}
                                >
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="max-h-52 overflow-y-auto divide-y divide-emerald-900/6 dark:divide-white/6">
                          {filteredStudents.length === 0 ? (
                            <div className="px-4 py-3 text-xs text-emerald-800/70 dark:text-emerald-200/70">
                              Nama siswa tidak ditemukan pada filter kelas ini.
                            </div>
                          ) : (
                            filteredStudents.map((stu) => (
                              <button
                                key={stu.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectStudent(stu);
                                }}
                                className="w-full min-h-[44px] px-4 py-2 text-left flex items-center justify-between gap-3 hover:bg-emerald-500/10 cursor-pointer"
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <UserAvatar
                                    role={UserRole.SISWA}
                                    name={stu.nama}
                                    jenisKelamin={stu.jenisKelamin}
                                    size="sm"
                                  />
                                  <span className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 truncate">
                                    {stu.nama}
                                  </span>
                                </span>
                                <span className="text-xs font-mono-tabular text-emerald-700 dark:text-emerald-300 shrink-0">
                                  {stu.kelas} · Absen {stu.noAbsen}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Input 2 & 3: Kelas & No Absen */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="login-kelas"
                        className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100 mb-1.5"
                      >
                        Kelas
                      </label>
                      <select
                        id="login-kelas"
                        value={kelas}
                        onChange={(e) => {
                          const val = e.target.value;
                          setKelas(val);
                          setDropdownClassFilter(val || "SEMUA");
                        }}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-emerald-950 dark:text-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-sm"
                      >
                        <option value="">Pilih Kelas</option>
                        {availableClasses.map((kls) => (
                          <option key={kls} value={kls}>
                            {kls}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="login-absen"
                        className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100 mb-1.5"
                      >
                        No Absen
                      </label>
                      <input
                        id="login-absen"
                        type="number"
                        min={1}
                        max={99}
                        value={noAbsen}
                        onChange={(e) => setNoAbsen(e.target.value)}
                        placeholder="Contoh: 12"
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-emerald-950 dark:text-emerald-50 placeholder:text-emerald-800/45 dark:placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-sm font-mono-tabular"
                      />
                    </div>
                  </div>

                  <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 pt-1">
                    Masuk sebagai siswa tidak memerlukan kata sandi. Token Ujian akan diminta saat Anda memilih mata pelajaran.
                  </p>
                </>
              ) : (
                <>
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 flex items-center gap-3.5">
                    <UserAvatar role={role} size="md" />
                    <div className="text-xs text-emerald-900 dark:text-emerald-100 leading-relaxed">
                      {role === UserRole.ADMIN
                        ? "Panel Admin memberikan kendali penuh atas identitas sekolah, manajemen token ujian, bank soal, data siswa, peninjauan uraian, dan backup JSON."
                        : "Panel Guru memungkinkan Anda mengelola bank soal & TP, memantau data siswa, serta meninjau hasil koreksi AI pada soal uraian."}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-sm font-semibold text-emerald-950 dark:text-emerald-100 mb-1.5"
                    >
                      Kata Sandi {role === UserRole.ADMIN ? "Admin" : "Guru"}
                    </label>
                    <div className="relative">
                      <KeyRound
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-700/60 dark:text-emerald-300/60"
                      />
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          role === UserRole.ADMIN
                            ? "Masukkan kata sandi admin..."
                            : "Masukkan kata sandi guru..."
                        }
                        className="w-full min-h-[46px] pl-10 pr-11 py-2.5 rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/12 dark:border-white/12 text-emerald-950 dark:text-emerald-50 placeholder:text-emerald-800/45 dark:placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-emerald-700/70 dark:text-emerald-200/70 hover:text-emerald-900 dark:hover:text-white cursor-pointer"
                        aria-label="Tampilkan atau sembunyikan kata sandi"
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-800/65 dark:text-emerald-200/65">
                      Default bawaan:{" "}
                      <span className="font-mono-tabular font-semibold">
                        {role === UserRole.ADMIN ? "admin123" : "guru123"}
                      </span>
                    </p>
                  </div>
                </>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[48px] py-3 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {role === UserRole.SISWA
                    ? "Masuk ke Portal Ujian"
                    : role === UserRole.GURU
                    ? "Masuk sebagai Guru"
                    : "Buka Pengaturan Admin"}
                </span>
                <ArrowRight size={17} />
              </button>
            </form>
          </section>
        </div>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-6 py-4 text-center text-xs text-emerald-800/65 dark:text-emerald-200/60">
        {settings.judulAplikasi} · {settings.namaSekolah} ·{" "}
        {settings.teksFooterLogin || "Data tersimpan lokal di browser Anda"}
      </footer>
    </div>
  );
}
