import { useCallback, useEffect, useState } from "react";
import { AdminPanel } from "./components/AdminPanel";
import { ExamRunner } from "./components/ExamRunner";
import { LoginView } from "./components/LoginView";
import { StudentDashboard } from "./components/StudentDashboard";
import {
  ActiveSession,
  AppDataState,
  InProgressExam,
  JenisAsesmen,
  MAX_EXAM_ATTEMPTS,
  StudentSubmission,
  SubjectConfig,
  TaskSubmission,
  UserRole,
} from "./types/cbt";
import {
  clearInProgressExam,
  clearSession,
  loadAppData,
  loadInProgressExam,
  loadSession,
  loadTheme,
  resetAppData,
  saveAppData,
  saveSession,
  saveTheme,
} from "./utils/storage";
import { getSubjectClass, isSameClass } from "./utils/classAccess";
import { sendSubmissionToSheetsWebhook } from "./utils/sheetsWebhook";
import { testRealtimeDbConnection } from "./utils/firebaseClient";
import {
  flushPendingSyncQueue,
  mergeQuestionBanksBySubject,
  saveSubmissionToRealtimeDb,
  saveTaskSubmissionToRealtimeDb,
  subscribeToRealtimeDatabase,
  updateSubmissionSheetsStatusInRealtimeDb,
} from "./utils/firestoreSync";
import { isRemedialSubmission } from "./utils/remedial";
import {
  sanitizeQuestionPackageRules,
  selectQuestionsForPackage,
} from "./utils/questionPackage";

export interface CloudSyncNotice {
  status: "saving" | "success" | "error";
  message: string;
}

export default function App() {
  const [data, setData] = useState<AppDataState>(() => loadAppData());
  const [session, setSession] = useState<ActiveSession | null>(() => loadSession());
  const [theme, setTheme] = useState<"light" | "dark">(() => loadTheme());
  const [activeExamSubject, setActiveExamSubject] = useState<SubjectConfig | null>(null);
  const [activeExamMode, setActiveExamMode] = useState<JenisAsesmen>("utama");
  const [inProgressExam, setInProgressExam] = useState<InProgressExam | null>(() =>
    loadInProgressExam()
  );
  const [lastSubmittedResult, setLastSubmittedResult] = useState<StudentSubmission | null>(null);
  const [aiNotice, setAiNotice] = useState<string>("");
  const [cloudSyncNotice, setCloudSyncNotice] = useState<CloudSyncNotice | null>(null);
  const [firebaseRevision, setFirebaseRevision] = useState(0);
  const [firebaseStatus, setFirebaseStatus] = useState<{
    state: "connected" | "offline" | "error";
    detail: string;
  }>({ state: "offline", detail: "Menghubungkan ke Firebase Realtime Database..." });

  // Sync dark class & document title
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.title = `${data.settings.judulAplikasi} — ${data.settings.namaSekolah}`;
  }, [data.settings.judulAplikasi, data.settings.namaSekolah]);

  // Real-time Firebase Realtime Database (onValue) + startup test + offline queue flush
  useEffect(() => {
    let active = true;

    void testRealtimeDbConnection().then((res) => {
      if (!active) return;
      if (res.ok) {
        setFirebaseStatus({ state: "connected", detail: res.message });
        void flushPendingSyncQueue();
      } else {
        setFirebaseStatus({
          state: res.offline ? "offline" : "error",
          detail: res.message,
        });
      }
    });

    const unsubscribe = subscribeToRealtimeDatabase({
      onConnectionChange: (state, detail) => {
        if (!active) return;
        setFirebaseStatus({ state, detail: detail || "" });
      },
      onSubmissionsSnapshot: (remoteSubmissions) => {
        if (!active) return;
        setData((prev) => {
          const remoteIds = new Set(remoteSubmissions.map((r) => r.id));
          // Pertahankan hasil lokal yang masih offline/pending belum masuk ke Realtime Database
          const pendingLocalOnly = prev.submissions.filter(
            (localSub) =>
              !remoteIds.has(localSub.id) && localSub.firebaseSyncStatus !== "synced"
          );
          const mergedSubmissions = [...remoteSubmissions, ...pendingLocalOnly].sort(
            (a, b) =>
              new Date(a.waktuSelesai || 0).getTime() - new Date(b.waktuSelesai || 0).getTime()
          );
          const next = { ...prev, submissions: mergedSubmissions };
          saveAppData(next);
          return next;
        });

        // Perbarui layar hasil siswa secara real-time saat guru menyimpan nilai koreksi uraian/remidial
        setLastSubmittedResult((curr) => {
          if (!curr) return null;
          const updated = remoteSubmissions.find((r) => r.id === curr.id);
          return updated ? { ...curr, ...updated } : curr;
        });
      },
      onTaskSubmissionsSnapshot: (remoteTasks) => {
        if (!active) return;
        setData((prev) => {
          const remoteIds = new Set(remoteTasks.map((r) => r.id));
          const pendingLocalOnly = (prev.taskSubmissions || []).filter(
            (localTask) =>
              !remoteIds.has(localTask.id) && localTask.firebaseSyncStatus !== "synced"
          );
          const mergedTasks = [...remoteTasks, ...pendingLocalOnly].sort(
            (a, b) =>
              new Date(a.waktuSelesai || 0).getTime() - new Date(b.waktuSelesai || 0).getTime()
          );
          const next = { ...prev, taskSubmissions: mergedTasks };
          saveAppData(next);
          return next;
        });
      },
      onSettingsSnapshot: (remoteSettings) => {
        if (!active) return;
        setData((prev) => {
          const nextSettings = {
            ...prev.settings,
            ...remoteSettings,
            pengaturanPaketSoal: sanitizeQuestionPackageRules(
              remoteSettings.pengaturanPaketSoal
            ),
            passwordAdmin: prev.settings.passwordAdmin,
            passwordGuru: prev.settings.passwordGuru,
          };
          const next = { ...prev, settings: nextSettings };
          saveAppData(next);
          return next;
        });
      },
      onSubjectsSnapshot: (remoteSubjects) => {
        if (!active) return;
        setData((prev) => {
          const next = { ...prev, subjects: remoteSubjects };
          saveAppData(next);
          return next;
        });
      },
      onStudentsSnapshot: (remoteStudents) => {
        if (!active) return;
        setData((prev) => {
          const next = { ...prev, students: remoteStudents };
          saveAppData(next);
          return next;
        });
      },
      onQuestionBanksSnapshot: (remoteBanks) => {
        if (!active || remoteBanks.length === 0) return;
        setData((prev) => {
          const next = {
            ...prev,
            questions: mergeQuestionBanksBySubject(prev.questions, remoteBanks, "ujian"),
            practiceQuestions: mergeQuestionBanksBySubject(
              prev.practiceQuestions,
              remoteBanks,
              "latihan"
            ),
            remedialQuestions: mergeQuestionBanksBySubject(
              prev.remedialQuestions,
              remoteBanks,
              "remidial"
            ),
          };
          saveAppData(next);
          return next;
        });
      },
    });

    const handleOnline = () => {
      void flushPendingSyncQueue();
    };
    window.addEventListener("online", handleOnline);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("online", handleOnline);
    };
  }, [firebaseRevision]);

  const handleUpdateData = useCallback(
    (updater: (prev: AppDataState) => AppDataState) => {
      setData((prev) => {
        const next = updater(prev);
        saveAppData(next);
        return next;
      });
    },
    []
  );

  const handleResetAllData = useCallback(() => {
    const fresh = resetAppData();
    setData(fresh);
  }, []);

  const handleFirebaseConfigChanged = useCallback(() => {
    setFirebaseRevision((prev) => prev + 1);
  }, []);

  const handleRetryPendingSync = useCallback(async () => {
    setCloudSyncNotice({
      status: "saving",
      message: "Mengirim ulang hasil ujian ke Firebase Realtime Database...",
    });
    const flushed = await flushPendingSyncQueue();
    if (flushed > 0) {
      setCloudSyncNotice({
        status: "success",
        message: `Berhasil! ${flushed} data hasil ujian terkirim ke Firebase Realtime Database (/hasil_ujian).`,
      });
    } else {
      const check = await testRealtimeDbConnection();
      setCloudSyncNotice({
        status: check.ok ? "success" : "error",
        message: check.ok
          ? "Semua data hasil ujian sudah tersinkronisasi dengan Firebase Realtime Database."
          : `Gagal mengirim ulang ke Firebase Realtime Database: ${check.message}`,
      });
    }
  }, []);

  const handleLogin = (newSession: ActiveSession) => {
    saveSession(newSession);
    setSession(newSession);
    setActiveExamSubject(null);
    setActiveExamMode("utama");
    setLastSubmittedResult(null);
    setCloudSyncNotice(null);
  };

  const handleLogout = () => {
    clearSession();
    clearInProgressExam();
    setSession(null);
    setActiveExamSubject(null);
    setActiveExamMode("utama");
    setInProgressExam(null);
    setLastSubmittedResult(null);
    setCloudSyncNotice(null);
  };

  const handleStartExam = (subject: SubjectConfig, mode: JenisAsesmen = "utama") => {
    if (
      session?.role === UserRole.SISWA &&
      session.student &&
      !isSameClass(getSubjectClass(subject), session.student.kelas)
    ) {
      return;
    }
    if (session?.role === UserRole.SISWA && session.student) {
      const matchingSubs = data.submissions.filter(
        (s) =>
          s.mataPelajaran === subject.nama &&
          (s.studentId === session.student!.id ||
            (s.namaSiswa.toLowerCase() === session.student!.nama.toLowerCase() &&
              isSameClass(s.kelas, session.student!.kelas)))
      );

      if (mode === "remidial") {
        if (!data.settings.aksesMenuRemidial) {
          setAiNotice("Akses Remidial saat ini terkunci oleh Admin.");
          return;
        }
        const hasCompletedRemedial = matchingSubs.some((s) => isRemedialSubmission(s));
        if (hasCompletedRemedial) {
          return;
        }
      } else {
        const mainAttemptCount = matchingSubs.filter((s) => !isRemedialSubmission(s)).length;
        if (mainAttemptCount >= MAX_EXAM_ATTEMPTS) {
          return;
        }
      }
    }
    clearInProgressExam();
    setInProgressExam(null);
    setLastSubmittedResult(null);
    setCloudSyncNotice(null);
    setActiveExamMode(mode);
    setActiveExamSubject(subject);
  };

  const handleResumeExam = () => {
    if (!inProgressExam) return;
    const found = data.subjects.find((s) => s.id === inProgressExam.subjectId);
    const mode: JenisAsesmen =
      inProgressExam.jenisAsesmen === "remidial" ? "remidial" : "utama";
    if (
      found &&
      (!session?.student || isSameClass(getSubjectClass(found), session.student.kelas))
    ) {
      if (session?.student) {
        if (mode === "remidial" && !data.settings.aksesMenuRemidial) {
          setAiNotice("Akses Remidial saat ini terkunci oleh Admin.");
          return;
        }
        const matchingSubs = data.submissions.filter(
          (s) =>
            s.mataPelajaran === found.nama &&
            (s.studentId === session.student!.id ||
              (s.namaSiswa.toLowerCase() === session.student!.nama.toLowerCase() &&
                isSameClass(s.kelas, session.student!.kelas)))
        );
        const blocked =
          mode === "remidial"
            ? matchingSubs.some((s) => isRemedialSubmission(s))
            : matchingSubs.filter((s) => !isRemedialSubmission(s)).length >= MAX_EXAM_ATTEMPTS;

        if (blocked) {
          clearInProgressExam();
          setInProgressExam(null);
          return;
        }
      }
      setLastSubmittedResult(null);
      setActiveExamMode(mode);
      setActiveExamSubject(found);
    } else {
      clearInProgressExam();
      setInProgressExam(null);
    }
  };

  const handleFinishExam = (submission: StudentSubmission, aiWarning?: string) => {
    const subIsRemedial = isRemedialSubmission(submission);
    const priorCount = data.submissions.filter(
      (s) =>
        isRemedialSubmission(s) === subIsRemedial &&
        s.mataPelajaran === submission.mataPelajaran &&
        (s.studentId === submission.studentId ||
          (s.namaSiswa.toLowerCase() === submission.namaSiswa.toLowerCase() &&
            isSameClass(s.kelas, submission.kelas)))
    ).length;

    const webhookUrl = (data.settings.googleSheetsWebhookUrl || "").trim();
    const shouldAutoSend = Boolean(webhookUrl) && data.settings.googleSheetsAutoSend !== false;
    const examToken = activeExamSubject?.token || "CBT";

    const enrichedSubmission: StudentSubmission = {
      ...submission,
      attemptNumber: priorCount + 1,
      examToken,
      firebaseSyncStatus: "pending",
      sheetsSyncStatus: shouldAutoSend ? "pending" : undefined,
      sheetsSyncMessage: shouldAutoSend ? "Mengirim ke Google Sheets..." : undefined,
    };

    handleUpdateData((prev) => ({
      ...prev,
      submissions: [...prev.submissions, enrichedSubmission],
    }));
    setActiveExamSubject(null);
    setActiveExamMode("utama");
    setInProgressExam(null);
    setLastSubmittedResult(enrichedSubmission);
    if (aiWarning) {
      setAiNotice(aiWarning);
    }

    setCloudSyncNotice({
      status: "saving",
      message: "Menyimpan hasil ujian ke Firebase Realtime Database (/hasil_ujian)...",
    });

    // Simpan langsung ke node /hasil_ujian di Firebase Realtime Database (dengan fallback localStorage)
    void saveSubmissionToRealtimeDb(enrichedSubmission, examToken).then((rtdbRes) => {
      const nextFsStatus: StudentSubmission["firebaseSyncStatus"] = rtdbRes.ok
        ? "synced"
        : "offline";

      handleUpdateData((prev) => ({
        ...prev,
        submissions: prev.submissions.map((item) =>
          item.id === enrichedSubmission.id
            ? { ...item, firebaseSyncStatus: nextFsStatus }
            : item
        ),
      }));
      setLastSubmittedResult((curr) =>
        curr && curr.id === enrichedSubmission.id
          ? { ...curr, firebaseSyncStatus: nextFsStatus }
          : curr
      );

      if (rtdbRes.ok) {
        setCloudSyncNotice({
          status: "success",
          message: subIsRemedial
            ? "Berhasil! Hasil asesmen remidial (5 soal) tersimpan & nilai final Anda otomatis menjadi KKM."
            : "Berhasil! Hasil ujian Anda telah tersimpan ke Firebase Realtime Database (/hasil_ujian) dan langsung tampil di panel guru.",
        });
      } else {
        setCloudSyncNotice({
          status: "error",
          message: `Gagal menyimpan ke Firebase Realtime Database (${rtdbRes.error}). Hasil tetap aman tersimpan lokal di perangkat ini dan akan dikirim ulang otomatis saat online.`,
        });
      }
    });

    if (shouldAutoSend) {
      const snapshotSettings = data.settings;
      void sendSubmissionToSheetsWebhook(enrichedSubmission, snapshotSettings).then((res) => {
        const syncedAt = new Date().toISOString();
        const nextStatus: StudentSubmission["sheetsSyncStatus"] = res.ok ? "sent" : "failed";
        const nextMessage = res.ok ? "Terkirim otomatis ke Google Sheets" : res.error;

        handleUpdateData((prev) => ({
          ...prev,
          submissions: prev.submissions.map((item) =>
            item.id === enrichedSubmission.id
              ? {
                  ...item,
                  sheetsSyncStatus: nextStatus,
                  sheetsSyncMessage: nextMessage,
                  sheetsSyncedAt: syncedAt,
                }
              : item
          ),
        }));

        setLastSubmittedResult((curr) =>
          curr && curr.id === enrichedSubmission.id
            ? {
                ...curr,
                sheetsSyncStatus: nextStatus,
                sheetsSyncMessage: nextMessage,
                sheetsSyncedAt: syncedAt,
              }
            : curr
        );

        void updateSubmissionSheetsStatusInRealtimeDb(
          enrichedSubmission.id,
          nextStatus,
          nextMessage,
          syncedAt
        );
      });
    }
  };

  const handleSubmitTask = useCallback(
    (taskSub: TaskSubmission) => {
      if (!data.settings.aksesMenuTugas) {
        setAiNotice("Akses Menu Tugas saat ini terkunci oleh Admin.");
        return;
      }

      const priorCount = (data.taskSubmissions || []).filter(
        (t) =>
          t.mataPelajaran === taskSub.mataPelajaran &&
          (t.studentId === taskSub.studentId ||
            (t.namaSiswa.toLowerCase() === taskSub.namaSiswa.toLowerCase() &&
              isSameClass(t.kelas, taskSub.kelas)))
      ).length;

      const enrichedTask: TaskSubmission = {
        ...taskSub,
        attemptNumber: priorCount + 1,
        firebaseSyncStatus: "pending",
      };

      handleUpdateData((prev) => ({
        ...prev,
        taskSubmissions: [...(prev.taskSubmissions || []), enrichedTask],
      }));

      void saveTaskSubmissionToRealtimeDb(enrichedTask).then((res) => {
        const nextStatus: TaskSubmission["firebaseSyncStatus"] = res.ok
          ? "synced"
          : "offline";
        handleUpdateData((prev) => ({
          ...prev,
          taskSubmissions: (prev.taskSubmissions || []).map((item) =>
            item.id === enrichedTask.id
              ? { ...item, firebaseSyncStatus: nextStatus }
              : item
          ),
        }));
      });
    },
    [data.settings.aksesMenuTugas, data.taskSubmissions, handleUpdateData]
  );

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  if (!session) {
    return (
      <LoginView
        settings={data.settings}
        students={data.students}
        subjectCount={data.subjects.filter((s) => s.aktif).length}
        questionCount={data.questions.length}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogin={handleLogin}
      />
    );
  }

  if (session.role === UserRole.SISWA) {
    if (
      activeExamSubject &&
      session.student &&
      isSameClass(getSubjectClass(activeExamSubject), session.student.kelas)
    ) {
      const sourcePool =
        activeExamMode === "remidial" ? data.remedialQuestions : data.questions;
      const subjectQuestions = selectQuestionsForPackage(
        sourcePool,
        activeExamSubject.nama,
        session.student!.kelas,
        activeExamMode === "remidial" ? "remidial" : "ujian",
        data.subjects,
        data.settings
      );

      return (
        <ExamRunner
          subject={activeExamSubject}
          questions={subjectQuestions}
          session={session}
          examMode={activeExamMode}
          initialProgress={inProgressExam}
          onFinish={handleFinishExam}
          onExitWithoutSubmit={() => {
            setActiveExamSubject(null);
            setActiveExamMode("utama");
            setInProgressExam(null);
          }}
        />
      );
    }

    return (
      <StudentDashboard
        session={session}
        settings={data.settings}
        subjects={data.subjects}
        questions={data.questions}
        practiceQuestions={data.practiceQuestions}
        remedialQuestions={data.remedialQuestions}
        submissions={data.submissions}
        taskSubmissions={data.taskSubmissions || []}
        inProgressExam={inProgressExam}
        initialResultSubmission={lastSubmittedResult}
        onClearInitialResult={() => setLastSubmittedResult(null)}
        theme={theme}
        aiNotice={aiNotice}
        onDismissNotice={() => setAiNotice("")}
        cloudSyncNotice={cloudSyncNotice}
        onDismissCloudSyncNotice={() => setCloudSyncNotice(null)}
        onRetryCloudSync={() => void handleRetryPendingSync()}
        onToggleTheme={toggleTheme}
        onStartExam={(subject) => handleStartExam(subject, "utama")}
        onStartRemedial={(subject) => handleStartExam(subject, "remidial")}
        onSubmitTask={handleSubmitTask}
        onResumeExam={handleResumeExam}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <AdminPanel
      session={session}
      data={data}
      theme={theme}
      firebaseStatus={firebaseStatus}
      onFirebaseConfigChanged={handleFirebaseConfigChanged}
      onToggleTheme={toggleTheme}
      onUpdateData={handleUpdateData}
      onResetAllData={handleResetAllData}
      onLogout={handleLogout}
    />
  );
}
