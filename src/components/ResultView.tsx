import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { MAX_EXAM_ATTEMPTS, Question, StudentSubmission, TipeSoal } from "../types/cbt";
import { getTipeSoalLabel } from "../utils/grading";
import { isRemedialSubmission, resolveSubmissionRemedialStatus } from "../utils/remedial";

interface ResultViewProps {
  submission: StudentSubmission;
  allSubmissions?: StudentSubmission[];
  questions: Question[];
  tampilkanNilaiKeSiswa: boolean;
  labelLaporanHasil?: string;
  canAccessRemidial?: boolean;
  onOpenRemedialMenu?: () => void;
  onBack: () => void;
}

export function ResultView({
  submission,
  allSubmissions,
  questions,
  tampilkanNilaiKeSiswa,
  labelLaporanHasil,
  canAccessRemidial = true,
  onOpenRemedialMenu,
  onBack,
}: ResultViewProps) {
  const tpTercapai = submission.analisisTP.filter((tp) => tp.tercapai);
  const tpBelumTercapai = submission.analisisTP.filter((tp) => !tp.tercapai);
  const isRem = isRemedialSubmission(submission);
  const remStatus = resolveSubmissionRemedialStatus(
    submission,
    allSubmissions && allSubmissions.length > 0 ? allSubmissions : [submission]
  );
  const isReviewedByTeacher = Boolean(submission.sudahDitinjauGuru);
  const canShowScore = tampilkanNilaiKeSiswa || isReviewedByTeacher;

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}m ${rem}d`;
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl liquid-glass text-sm font-semibold text-emerald-900 dark:text-emerald-100 hover:bg-emerald-500/10 cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Kembali ke Daftar</span>
        </button>

        <div className="text-xs text-emerald-800/75 dark:text-emerald-200/75 font-mono-tabular">
          Selesai: {new Date(submission.waktuSelesai).toLocaleString("id-ID")} · Durasi{" "}
          {formatDuration(submission.durasiDetik)}
        </div>
      </div>

      {/* Hero Score Summary */}
      <section className="emerald-hero-surface rounded-3xl p-6 md:p-8 text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-200">
              <span>
                {isRem
                  ? "Laporan Hasil Asesmen Remidial (5 Soal)"
                  : labelLaporanHasil || "Laporan Hasil Asesmen"}{" "}
                · {submission.mataPelajaran}
                {!isRem && submission.attemptNumber
                  ? ` · Percobaan ke-${submission.attemptNumber} dari ${MAX_EXAM_ATTEMPTS}`
                  : ""}
              </span>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {submission.namaSiswa}
            </h2>
            <p className="text-sm text-emerald-100/85">
              Kelas {submission.kelas} · No. Absen {submission.noAbsen} · KKM {submission.kktp}
            </p>

            {/* Status Remidial Banner */}
            <div className="pt-1 flex flex-wrap items-center gap-2">
              {remStatus.status === "sudah_remidial" ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-400/20 border border-emerald-300/35 text-xs font-bold text-emerald-100">
                  <CheckCircle2 size={14} className="text-emerald-300" />
                  Status Remidial: Sudah Remidial · Nilai Final Otomatis KKM ({remStatus.nilaiFinal})
                </span>
              ) : remStatus.status === "perlu_remidial" ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-300/40 text-xs font-bold text-amber-100">
                  <AlertTriangle size={14} className="text-amber-300" />
                  Status Remidial: Perlu Remidial (Belum Mencapai KKM {submission.kktp})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-400/20 border border-emerald-300/35 text-xs font-bold text-emerald-100">
                  <Award size={14} className="text-emerald-300" />
                  Status Ketuntasan: Tuntas (Memenuhi KKM)
                </span>
              )}
            </div>

            {isRem && !submission.sudahDitinjauGuru && (
              <div className="inline-flex items-center gap-2 pt-1 text-xs text-amber-200">
                <Clock size={14} />
                <span>
                  Jawaban 5 soal remidial tersimpan untuk dikoreksi guru. Nilai final Anda sudah otomatis menjadi KKM ({submission.kktp}).
                </span>
              </div>
            )}

            {!isRem && submission.perluTinjauanGuru && !submission.sudahDitinjauGuru && (
              <div className="inline-flex items-center gap-2 pt-1 text-xs text-amber-200">
                <Sparkles size={14} />
                <span>
                  Soal uraian telah dinilai otomatis oleh AI dan tersedia untuk ditinjau guru.
                </span>
              </div>
            )}
            {submission.sudahDitinjauGuru && (
              <div className="inline-flex items-center gap-2 pt-1 text-xs text-emerald-200 font-semibold">
                <UserCheck size={14} />
                <span>
                  {isRem
                    ? `Jawaban remidial telah dikoreksi guru · Nilai Final: ${remStatus.nilaiFinal}/100.`
                    : `Jawaban telah dikoreksi dan Nilai Final (${remStatus.nilaiFinal}/100) telah disahkan oleh guru.`}
                </span>
              </div>
            )}
          </div>

          {canShowScore ? (
            <div className="rounded-2xl bg-white/12 border border-white/20 px-7 py-5 flex items-center gap-6 shrink-0">
              <div>
                <div className="text-xs text-emerald-200 font-medium">
                  {isReviewedByTeacher
                    ? remStatus.status === "sudah_remidial"
                      ? "Nilai Final (KKM · Dikoreksi Guru)"
                      : "Nilai Final (Dikoreksi Guru)"
                    : remStatus.status === "sudah_remidial"
                    ? "Nilai Final (KKM)"
                    : "Nilai Final"}
                </div>
                <div className="text-4xl font-extrabold font-mono-tabular mt-0.5">
                  {remStatus.nilaiFinal}
                  <span className="text-base font-normal text-emerald-200/80">/100</span>
                </div>
                <div className="text-xs text-emerald-100/80 font-mono-tabular mt-1">
                  {isRem
                    ? `Skor 5 Soal: ${remStatus.skorAsli}/100 (${submission.totalPoinDiperoleh}/${submission.totalPoinMaksimal} Poin)`
                    : `${submission.totalPoinDiperoleh} / ${submission.totalPoinMaksimal} Poin${
                        isReviewedByTeacher ? " · Disahkan Guru" : ""
                      }`}
                </div>
              </div>
              <div className="h-12 w-px bg-white/20" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-xs text-emerald-200 font-medium">Status</div>
                <div className="inline-flex items-center gap-1.5 text-sm font-bold">
                  {remStatus.status === "tuntas" ? (
                    <>
                      <Award size={18} className="text-emerald-300" />
                      <span className="text-emerald-200">Tuntas</span>
                    </>
                  ) : remStatus.status === "sudah_remidial" ? (
                    <>
                      <CheckCircle2 size={18} className="text-emerald-300" />
                      <span className="text-emerald-200">Sudah Remidial</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle size={18} className="text-amber-300" />
                      <span className="text-amber-200">Perlu Remidial</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white/12 border border-white/20 px-6 py-4 text-sm text-emerald-100">
              <div className="flex items-center gap-2 font-semibold">
                <Clock size={16} />
                <span>Jawaban Berhasil Dikumpulkan</span>
              </div>
              <p className="text-xs text-emerald-200/85 mt-1">
                Nilai numerik menunggu rilis resmi dari Guru / Admin.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Ajakan Menu Remidial jika belum mencapai KKM */}
      {remStatus.status === "perlu_remidial" && onOpenRemedialMenu && (
        <section className="rounded-3xl liquid-glass border-amber-500/40 bg-amber-50/85 dark:bg-amber-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Status Remidial: Anda Perlu Mengikuti Remidial ({submission.mataPelajaran})
              </h3>
              <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                Nilai Anda ({remStatus.skorAsli}) belum mencapai KKM ({submission.kktp}). Kerjakan 5 soal di menu Remidial agar Nilai Final otomatis menjadi KKM ({submission.kktp}).
              </p>
            </div>
          </div>
          {canAccessRemidial ? (
            <button
              type="button"
              onClick={onOpenRemedialMenu}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold shrink-0 cursor-pointer"
            >
              <RefreshCw size={15} />
              <span>Buka Remidial (5 Soal)</span>
            </button>
          ) : (
            <div
              className="inline-flex items-center justify-center p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-900 dark:text-amber-100 shrink-0"
              title="Remidial terkunci"
              aria-label="Remidial terkunci"
            >
              <Lock size={16} />
            </div>
          )}
        </section>
      )}

      {/* Catatan Pelanggaran Anti-Cheat (jika ada) */}
      {(submission.autoSubmitPelanggaran || (submission.jumlahPelanggaran || 0) > 0) && (
        <section className="rounded-3xl liquid-glass border-red-500/40 bg-red-50/80 dark:bg-red-950/30 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-red-700 dark:text-red-300">
              <ShieldAlert size={20} className="shrink-0" />
              <div>
                <h3 className="text-sm font-bold">
                  {submission.autoSubmitPelanggaran
                    ? "Ujian Terkunci & Dikirim Otomatis (Batas Pelanggaran Tercapai)"
                    : "Catatan Pengawasan Anti-Mencontek"}
                </h3>
                <p className="text-xs text-red-800/80 dark:text-red-200/80">
                  Tercatat {submission.jumlahPelanggaran || 0} kali pelanggaran fokus/tab selama sesi ujian dan telah dilaporkan ke panel guru.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-bold font-mono-tabular">
              {submission.jumlahPelanggaran || 0}/3 Pelanggaran
            </span>
          </div>

          {submission.riwayatPelanggaran && submission.riwayatPelanggaran.length > 0 && (
            <ul className="divide-y divide-red-500/15 text-xs text-red-900 dark:text-red-100 bg-white/60 dark:bg-red-950/40 rounded-xl px-4 py-1">
              {submission.riwayatPelanggaran.map((log, idx) => (
                <li key={idx} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="font-mono-tabular">#{log.pelanggaranKe}</strong> · {log.alasan}
                  </span>
                  <span className="font-mono-tabular text-[11px] opacity-75">
                    {new Date(log.waktu).toLocaleTimeString("id-ID")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Analisis Tujuan Pembelajaran (TP) - Two Distinct Boxes */}
      <section className="space-y-3">
        <div>
          <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
            Analisis Tujuan Pembelajaran (TP)
          </h3>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Pemetaan penguasaan kompetensi berdasarkan ambang batas KKTP ({submission.kktp}%).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kotak 1: TP Sudah Tercapai (Hijau) */}
          <div className="rounded-3xl liquid-glass border-emerald-500/30 bg-emerald-50/75 dark:bg-emerald-950/45 p-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-emerald-500/20">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 size={20} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h4 className="font-bold text-emerald-900 dark:text-emerald-100 text-base">
                  TP Sudah Tercapai
                </h4>
              </div>
              <span className="text-xs font-semibold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                {tpTercapai.length} Kompetensi
              </span>
            </div>

            {tpTercapai.length === 0 ? (
              <p className="py-6 text-sm text-emerald-800/70 dark:text-emerald-200/70">
                Belum ada Tujuan Pembelajaran yang mencapai batas KKTP pada ujian ini.
              </p>
            ) : (
              <ul className="divide-y divide-emerald-500/15 mt-2">
                {tpTercapai.map((tp) => (
                  <li key={tp.kodeTP} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                        {tp.kodeTP}
                      </div>
                      <p className="mt-1 text-sm text-emerald-950 dark:text-emerald-50 leading-snug">
                        {tp.deskripsiTP}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                        {tp.persentase}%
                      </div>
                      <div className="text-xs font-mono-tabular text-emerald-800/65 dark:text-emerald-200/65">
                        {tp.skorDiperoleh}/{tp.bobotMaksimal}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Kotak 2: TP Belum Tercapai / Perlu Bimbingan (Kuning/Merah) */}
          <div className="rounded-3xl liquid-glass border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/25 p-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-amber-500/20">
              <div className="flex items-center gap-2.5">
                <AlertTriangle size={20} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <h4 className="font-bold text-amber-950 dark:text-amber-100 text-base">
                  TP Belum Tercapai / Perlu Bimbingan
                </h4>
              </div>
              <span className="text-xs font-semibold font-mono-tabular text-amber-700 dark:text-amber-300">
                {tpBelumTercapai.length} Kompetensi
              </span>
            </div>

            {tpBelumTercapai.length === 0 ? (
              <p className="py-6 text-sm text-emerald-800 dark:text-emerald-200">
                Selamat! Seluruh Tujuan Pembelajaran pada mata pelajaran ini sudah tercapai.
              </p>
            ) : (
              <ul className="divide-y divide-amber-500/15 mt-2">
                {tpBelumTercapai.map((tp) => (
                  <li key={tp.kodeTP} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs font-bold font-mono-tabular text-red-700 dark:text-amber-300">
                        {tp.kodeTP}
                      </div>
                      <p className="mt-1 text-sm text-amber-950 dark:text-amber-50 leading-snug">
                        {tp.deskripsiTP}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-tabular text-red-700 dark:text-red-300">
                        {tp.persentase}%
                      </div>
                      <div className="text-xs font-mono-tabular text-amber-900/65 dark:text-amber-200/65">
                        {tp.skorDiperoleh}/{tp.bobotMaksimal}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Detail Evaluasi Per Soal */}
      {canShowScore && (
        <section className="liquid-glass rounded-3xl p-6 space-y-4">
          <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
            Rincian Evaluasi &amp; Koreksi Jawaban
          </h3>

          <div className="divide-y divide-emerald-500/15">
            {submission.detailJawaban.map((detail, index) => {
              const q = questions.find((item) => item.id === detail.questionId);
              const jawabanFormatted = Array.isArray(detail.jawabanSiswa)
                ? detail.jawabanSiswa.join("\n") || "Tidak dijawab"
                : detail.jawabanSiswa || "Tidak dijawab";

              return (
                <div key={detail.questionId} className="py-5 first:pt-2 last:pb-1 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-emerald-800/75 dark:text-emerald-200/75 flex flex-wrap items-center gap-2">
                      <span>
                        Soal {index + 1} · {getTipeSoalLabel(detail.tipeSoal)} ·{" "}
                        <span className="font-mono-tabular font-semibold">{detail.kodeTP}</span>
                      </span>
                      {detail.dinilaiOleh === "guru" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                          <UserCheck size={11} />
                          Dikoreksi Guru
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-bold font-mono-tabular">
                      {detail.skorDiperoleh >= detail.bobotMaksimal ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 size={14} />
                          {detail.skorDiperoleh}/{detail.bobotMaksimal} Poin
                        </span>
                      ) : detail.skorDiperoleh > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                          <Sparkles size={14} />
                          {detail.skorDiperoleh}/{detail.bobotMaksimal} Poin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                          <XCircle size={14} />
                          {detail.skorDiperoleh}/{detail.bobotMaksimal} Poin
                        </span>
                      )}
                    </div>
                  </div>

                  {q && (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50 leading-relaxed whitespace-pre-wrap break-words">
                        {q.pertanyaan}
                      </p>
                      {q.gambarUrl && (
                        <img
                          src={q.gambarUrl}
                          alt={q.gambarAlt || `Ilustrasi soal ${index + 1}`}
                          className="max-h-56 max-w-full rounded-2xl border border-emerald-900/10 dark:border-white/12 bg-white/85 dark:bg-emerald-950/50 object-contain p-1.5"
                        />
                      )}
                    </div>
                  )}

                  <div className="text-sm text-emerald-900 dark:text-emerald-100/90 bg-white/60 dark:bg-emerald-950/50 rounded-xl px-4 py-3 border border-emerald-500/15">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 block mb-1">
                      Jawaban Anda:
                    </span>
                    <div className="leading-relaxed whitespace-pre-wrap break-words">
                      {jawabanFormatted}
                    </div>
                  </div>

                  {((detail.tipeSoal === TipeSoal.URAIAN && detail.catatanAI) || detail.catatanGuru) && (
                    <div className="text-xs text-emerald-900 dark:text-emerald-100 bg-emerald-500/10 rounded-xl px-4 py-3 border border-emerald-500/20 flex items-start gap-2.5">
                      <Sparkles size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1.5 leading-relaxed min-w-0">
                        {detail.catatanAI && (
                          <div>
                            <span className="font-bold">Evaluasi AI Auto-Grading: </span>
                            <span className="whitespace-pre-wrap break-words">{detail.catatanAI}</span>
                          </div>
                        )}
                        {detail.catatanGuru && (
                          <div
                            className={`${
                              detail.catatanAI ? "pt-1.5 border-t border-emerald-500/20 " : ""
                            }font-medium`}
                          >
                            <span className="font-bold">Catatan Guru: </span>
                            <span className="whitespace-pre-wrap break-words">{detail.catatanGuru}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
