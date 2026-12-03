import React, { useState } from "react";
import {
  Check,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  UploadCloud,
  Wand2,
} from "lucide-react";
import {
  AppDataState,
  FirebaseConfigData,
  FirebaseStoredPreference,
} from "../../types/cbt";
import {
  DEFAULT_FIREBASE_CONFIG,
  DEFAULT_RTDB_URL,
  extractProjectIdFromUrl,
  isFirebaseConfigValid,
  loadFirebasePreference,
  normalizeDatabaseUrl,
  parseFirebaseConfigInput,
  reinitializeFirebaseRuntime,
  testRealtimeDbConnection,
} from "../../utils/firebaseClient";
import {
  flushPendingSyncQueue,
  getPendingSyncCount,
  pushAllLocalDataToRealtimeDb,
  RTDB_RULES_REFERENCE,
} from "../../utils/firestoreSync";

interface FirebaseSettingsTabProps {
  data: AppDataState;
  firebaseStatus: { state: "connected" | "offline" | "error"; detail: string };
  onFirebaseConfigChanged: () => void;
  onToast: (msg: string) => void;
  cardClass: string;
  inputClass: string;
}

export function FirebaseSettingsTab({
  data,
  firebaseStatus,
  onFirebaseConfigChanged,
  onToast,
  cardClass,
  inputClass,
}: FirebaseSettingsTabProps) {
  const initialPref = loadFirebasePreference();
  const initialConfig: FirebaseConfigData =
    initialPref.useCustomConfig && isFirebaseConfigValid(initialPref.customConfig)
      ? { ...initialPref.customConfig }
      : { ...DEFAULT_FIREBASE_CONFIG };

  const [enabled, setEnabled] = useState<boolean>(initialPref.enabled);
  const [useCustomConfig, setUseCustomConfig] = useState<boolean>(initialPref.useCustomConfig);
  const [configDraft, setConfigDraft] = useState<FirebaseConfigData>(initialConfig);
  const [pasteSnippet, setPasteSnippet] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedJustNow, setSavedJustNow] = useState(false);
  const [testing, setTesting] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pushedJustNow, setPushedJustNow] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [showRulesRef, setShowRulesRef] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(() => getPendingSyncCount());

  const handleParseSnippet = () => {
    const parsed = parseFirebaseConfigInput(pasteSnippet);
    if (!parsed.ok) {
      setActionFeedback({ ok: false, message: parsed.error });
      return;
    }
    setConfigDraft(parsed.config);
    setUseCustomConfig(true);
    setActionFeedback({
      ok: true,
      message: `URL Realtime Database (${parsed.config.databaseURL}) berhasil dibaca. Klik Simpan & Hubungkan untuk mengaktifkan.`,
    });
    setPasteSnippet("");
  };

  const handleSaveFirebase = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionFeedback(null);

    const normalizedUrl = normalizeDatabaseUrl(configDraft.databaseURL);
    if (enabled && !isFirebaseConfigValid({ databaseURL: normalizedUrl })) {
      setActionFeedback({
        ok: false,
        message:
          "URL Firebase Realtime Database tidak valid. Harus diawali https:// dan berakhiran .firebasedatabase.app atau .firebaseio.com.",
      });
      return;
    }

    const isSameAsDefault =
      normalizedUrl === DEFAULT_RTDB_URL &&
      !(configDraft.apiKey || "").trim() &&
      !(configDraft.appId || "").trim();

    const nextPref: FirebaseStoredPreference = {
      enabled,
      useCustomConfig: !isSameAsDefault && useCustomConfig,
      customConfig: !isSameAsDefault
        ? {
            databaseURL: normalizedUrl,
            projectId:
              (configDraft.projectId || "").trim() || extractProjectIdFromUrl(normalizedUrl),
            apiKey: (configDraft.apiKey || "").trim(),
            authDomain: (configDraft.authDomain || "").trim(),
            storageBucket: (configDraft.storageBucket || "").trim(),
            messagingSenderId: (configDraft.messagingSenderId || "").trim(),
            appId: (configDraft.appId || "").trim(),
          }
        : undefined,
    };

    setSaving(true);
    await reinitializeFirebaseRuntime(nextPref);
    onFirebaseConfigChanged();

    if (enabled) {
      const testRes = await testRealtimeDbConnection();
      setSaving(false);
      setSavedJustNow(true);
      window.setTimeout(() => setSavedJustNow(false), 3000);
      setActionFeedback({ ok: testRes.ok, message: testRes.message });
      onToast(
        testRes.ok
          ? "Firebase Realtime Database terhubung secara real-time."
          : "Konfigurasi tersimpan (mode cadangan offline aktif)."
      );
      if (testRes.ok) {
        const flushed = await flushPendingSyncQueue();
        setPendingCount(getPendingSyncCount());
        if (flushed > 0) {
          onToast(`${flushed} data ujian offline berhasil disinkronkan ke Realtime Database.`);
        }
      }
    } else {
      setSaving(false);
      setSavedJustNow(true);
      window.setTimeout(() => setSavedJustNow(false), 3000);
      setActionFeedback({
        ok: true,
        message: "Sinkronisasi Firebase dinonaktifkan. Aplikasi berjalan menggunakan localStorage.",
      });
      onToast("Mode lokal (offline) diaktifkan.");
    }
  };

  const handleRestoreDefault = async () => {
    setConfigDraft({ ...DEFAULT_FIREBASE_CONFIG });
    setUseCustomConfig(false);
    setEnabled(true);
    setActionFeedback(null);
    await reinitializeFirebaseRuntime({
      enabled: true,
      useCustomConfig: false,
    });
    onFirebaseConfigChanged();
    const res = await testRealtimeDbConnection();
    setActionFeedback({ ok: res.ok, message: res.message });
    onToast("URL Firebase Realtime Database utama dipulihkan.");
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setActionFeedback(null);
    const res = await testRealtimeDbConnection();
    if (res.ok) {
      await flushPendingSyncQueue();
      setPendingCount(getPendingSyncCount());
    }
    setTesting(false);
    setActionFeedback({ ok: res.ok, message: res.message });
  };

  const handlePushAllToRtdb = async () => {
    setPushing(true);
    setActionFeedback(null);
    const res = await pushAllLocalDataToRealtimeDb(data, "admin", true);
    setPushing(false);
    if (res.ok) {
      setPendingCount(getPendingSyncCount());
      setPushedJustNow(true);
      window.setTimeout(() => setPushedJustNow(false), 3000);
      const msg = `Sinkronisasi berhasil: pengaturan, token, ${data.students.length} siswa, ${res.counts.banks} bank soal, dan ${res.counts.submissions} hasil ujian tersimpan di Firebase Realtime Database.`;
      setActionFeedback({ ok: true, message: msg });
      onToast("Seluruh data lokal berhasil diunggah ke Firebase Realtime Database.");
    } else {
      setActionFeedback({
        ok: false,
        message: `Gagal mengunggah ke Firebase Realtime Database: ${res.error}`,
      });
    }
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(RTDB_RULES_REFERENCE);
      setCopiedRules(true);
      onToast("Referensi Rules Realtime Database disalin.");
      window.setTimeout(() => setCopiedRules(false), 2500);
    } catch {
      onToast("Gagal menyalin otomatis. Silakan blok dan salin manual.");
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void handleSaveFirebase(e)} className={`${cardClass} p-6 space-y-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
              Firebase Realtime Database (Sinkronisasi Real-Time Multi-Perangkat)
            </h3>
            <p className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5 leading-relaxed">
              Menghubungkan HP siswa, Chromebook, dan laptop guru/admin secara real-time melalui node{" "}
              <span className="font-mono font-semibold">/hasil_ujian</span>,{" "}
              <span className="font-mono font-semibold">/cbt_config</span>, dan{" "}
              <span className="font-mono font-semibold">/cbt_bank_soal</span> dengan cadangan otomatis{" "}
              <span className="font-mono font-semibold">localStorage</span> jika offline.
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-semibold border shrink-0 ${
              firebaseStatus.state === "connected"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200"
                : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200"
            }`}
          >
            {firebaseStatus.state === "connected" ? <Cloud size={14} /> : <CloudOff size={14} />}
            <span>
              {firebaseStatus.state === "connected"
                ? "Terhubung Real-Time"
                : "Cadangan Offline Aktif"}
            </span>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-emerald-950 dark:text-emerald-50 cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="accent-emerald-600 w-4 h-4"
          />
          <span>
            Aktifkan sinkronisasi real-time Firebase Realtime Database (fallback ke localStorage tetap aktif)
          </span>
        </label>

        {pendingCount > 0 && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            Terdapat <span className="font-bold font-mono-tabular">{pendingCount}</span> antrean data offline yang menunggu pengiriman ke Firebase Realtime Database.
          </div>
        )}

        {/* Primary Realtime Database URL */}
        <div>
          <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
            URL Firebase Realtime Database Utama (databaseURL) *
          </label>
          <input
            type="url"
            value={configDraft.databaseURL}
            onChange={(e) => {
              setUseCustomConfig(true);
              setConfigDraft({ ...configDraft, databaseURL: e.target.value });
            }}
            placeholder={DEFAULT_RTDB_URL}
            className={`${inputClass} font-mono text-xs`}
          />
          <p className="mt-1 text-[11px] text-emerald-800/65 dark:text-emerald-200/65">
            Default bersama: <span className="font-mono">{DEFAULT_RTDB_URL}</span>
          </p>
        </div>

        {/* Paste Raw Firebase Config Snippet */}
        <div className="rounded-2xl bg-[#f4f9f6] dark:bg-[#0d221c] border border-emerald-900/10 dark:border-white/10 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
              Tempel URL atau Firebase Config Lengkap (Opsional)
            </label>
            <button
              type="button"
              onClick={handleParseSnippet}
              disabled={!pasteSnippet.trim()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              <Wand2 size={13} />
              <span>Isi Otomatis</span>
            </button>
          </div>
          <textarea
            rows={2}
            value={pasteSnippet}
            onChange={(e) => setPasteSnippet(e.target.value)}
            placeholder={`Tempel URL RTDB langsung atau cuplikan const firebaseConfig = { databaseURL: "...", ... };`}
            className={`${inputClass} font-mono text-xs`}
          />
        </div>

        {/* Optional Web SDK Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
              Project ID (opsional)
            </label>
            <input
              type="text"
              value={configDraft.projectId || ""}
              onChange={(e) => {
                setUseCustomConfig(true);
                setConfigDraft({ ...configDraft, projectId: e.target.value });
              }}
              placeholder="asesmen-sas1-2627"
              className={`${inputClass} font-mono text-xs`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-emerald-900 dark:text-emerald-100 mb-1">
              API Key (opsional)
            </label>
            <input
              type="text"
              value={configDraft.apiKey || ""}
              onChange={(e) => {
                setUseCustomConfig(true);
                setConfigDraft({ ...configDraft, apiKey: e.target.value });
              }}
              placeholder="Kosongkan jika cukup menggunakan URL RTDB"
              className={`${inputClass} font-mono text-xs`}
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="submit"
            disabled={saving}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              savedJustNow
                ? "bg-emerald-500 hover:bg-emerald-600 animate-save-pulse"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {saving ? (
              <Loader2 size={14} className="animate-spin" />
            ) : savedJustNow ? (
              <Check size={14} />
            ) : (
              <Save size={14} />
            )}
            <span>
              {saving ? "Menghubungkan..." : savedJustNow ? "Tersimpan!" : "Simpan & Hubungkan"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || !enabled}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 bg-emerald-500/8 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer disabled:opacity-50"
          >
            {testing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            <span>Uji Koneksi</span>
          </button>

          <button
            type="button"
            onClick={() => void handlePushAllToRtdb()}
            disabled={pushing || !enabled}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
              pushedJustNow
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-200 animate-save-pulse"
                : "border-emerald-900/15 dark:border-white/15 hover:bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
            }`}
          >
            {pushing ? (
              <Loader2 size={14} className="animate-spin" />
            ) : pushedJustNow ? (
              <Check size={14} />
            ) : (
              <UploadCloud size={14} />
            )}
            <span>
              {pushing
                ? "Mengunggah..."
                : pushedJustNow
                ? "Terunggah!"
                : "Unggah Data Lokal ke Database"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleRestoreDefault()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-2xl border border-emerald-900/15 dark:border-white/15 hover:bg-emerald-500/10 text-xs font-semibold text-emerald-900 dark:text-emerald-100 cursor-pointer sm:ml-auto"
          >
            <RotateCcw size={13} />
            <span>Pulihkan URL Default</span>
          </button>
        </div>

        {actionFeedback && (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs font-medium border ${
              actionFeedback.ok
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-100"
                : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
            }`}
          >
            {actionFeedback.message}
          </div>
        )}
      </form>

      {/* Realtime Database Rules Reference */}
      <section className={`${cardClass} p-6 space-y-3`}>
        <button
          type="button"
          onClick={() => setShowRulesRef((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:text-emerald-600 cursor-pointer"
        >
          <Code2 size={14} />
          <span>
            {showRulesRef
              ? "Tutup Referensi Rules Firebase Realtime Database"
              : "Lihat Referensi Rules Firebase Realtime Database (Firebase Console → Rules)"}
          </span>
        </button>

        {showRulesRef && (
          <div className="rounded-xl bg-emerald-950/90 text-emerald-50 p-4 space-y-3 border border-emerald-500/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-emerald-200">
                Pastikan tab Rules di Firebase Console → Realtime Database mengizinkan baca &amp; tulis pada node /hasil_ujian, /cbt_config, dan /cbt_bank_soal.
              </span>
              <button
                type="button"
                onClick={() => void handleCopyRules()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {copiedRules ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedRules ? "Tersalin" : "Salin Rules"}</span>
              </button>
            </div>
            <pre className="text-[11px] leading-relaxed font-mono overflow-x-auto p-3 rounded-lg bg-black/35 text-emerald-100">
              <code>{RTDB_RULES_REFERENCE}</code>
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
