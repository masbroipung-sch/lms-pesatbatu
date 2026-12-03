import { AppDataState } from "../types/cbt";
import { loadFirebasePreference } from "./firebaseClient";

const EMBEDDED_SLOT = "<!-- CBT_EMBEDDED_DATA_SLOT -->";

function escapeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildStandaloneFromCurrentDocument(): string | null {
  if (typeof document === "undefined") return null;
  const hasBundledJs = Boolean(document.querySelector('script[data-cbt-bundle="js"]'));
  if (!hasBundledJs) return null;

  const clone = document.documentElement.cloneNode(true) as HTMLElement;
  const rootEl = clone.querySelector("#root");
  if (rootEl) {
    rootEl.innerHTML = "";
  }
  clone.querySelectorAll("#cbt-embedded-data").forEach((el) => el.remove());

  const bundleScript = clone.querySelector('script[data-cbt-bundle="js"]');
  if (bundleScript && bundleScript.parentNode) {
    const marker = document.createComment(" CBT_EMBEDDED_DATA_SLOT ");
    bundleScript.parentNode.insertBefore(marker, bundleScript);
  }

  return `<!doctype html>\n${clone.outerHTML}`;
}

function createExportSnapshot(
  data: AppDataState,
  includeSubmissions: boolean
): AppDataState {
  return {
    settings: data.settings,
    subjects: data.subjects,
    questions: data.questions,
    practiceQuestions: data.practiceQuestions,
    remedialQuestions: data.remedialQuestions,
    students: data.students,
    submissions: includeSubmissions ? data.submissions : [],
    taskSubmissions: includeSubmissions ? data.taskSubmissions : [],
  };
}

export async function buildStandaloneHtmlContent(
  data: AppDataState,
  options?: { includeSubmissions?: boolean }
): Promise<{ ok: true; html: string; sizeKb: number } | { ok: false; error: string }> {
  const includeSubmissions = Boolean(options?.includeSubmissions);

  let templateHtml: string | null = null;
  let serverError = "";

  if (typeof window !== "undefined" && window.location.protocol !== "file:") {
    try {
      const resp = await fetch("/api/standalone-html", { cache: "no-store" });
      const contentType = (resp.headers.get("content-type") || "").toLowerCase();
      if (resp.ok && contentType.includes("text/html")) {
        const text = await resp.text();
        if (text.includes('data-cbt-bundle="js"')) {
          templateHtml = text;
        }
      } else if (!resp.ok && contentType.includes("application/json")) {
        const errJson = (await resp.json().catch(() => null)) as { error?: string } | null;
        if (errJson?.error) {
          serverError = errJson.error;
        }
      }
    } catch {
      templateHtml = null;
    }
  }

  if (!templateHtml) {
    templateHtml = buildStandaloneFromCurrentDocument();
  }

  if (!templateHtml) {
    return {
      ok: false,
      error:
        serverError ||
        "Template satu file index.html belum tersedia dari server. Muat ulang halaman lalu coba kembali.",
    };
  }

  const snapshot = createExportSnapshot(data, includeSubmissions);
  const versionStamp = `cbt-${Date.now()}`;
  const firebasePref = loadFirebasePreference();
  const embeddedScript = `<script id="cbt-embedded-data">window.__CBT_EMBEDDED_VERSION__=${escapeJsonForScript(
    versionStamp
  )};window.__CBT_EMBEDDED_DATA__=${escapeJsonForScript(
    snapshot
  )};window.__CBT_FIREBASE_PREF__=${escapeJsonForScript(firebasePref)};</script>`;

  let finalHtml = templateHtml;

  const pageTitle = escapeHtmlText(
    `${data.settings.judulAplikasi} — ${data.settings.namaSekolah}`
  );
  finalHtml = finalHtml.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${pageTitle}</title>`);

  if (finalHtml.includes(EMBEDDED_SLOT)) {
    finalHtml = finalHtml.replace(EMBEDDED_SLOT, () => embeddedScript);
  } else if (finalHtml.includes('<script type="module" data-cbt-bundle="js">')) {
    finalHtml = finalHtml.replace(
      '<script type="module" data-cbt-bundle="js">',
      () => `${embeddedScript}\n    <script type="module" data-cbt-bundle="js">`
    );
  } else {
    finalHtml = finalHtml.replace("</body>", () => `${embeddedScript}\n  </body>`);
  }

  const sizeKb = Math.round(new Blob([finalHtml], { type: "text/html;charset=utf-8" }).size / 1024);
  return { ok: true, html: finalHtml, sizeKb };
}

export function triggerBlobHtmlDownload(html: string, filename = "index.html"): void {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Tunda revokeObjectURL agar browser selesai membaca blob berukuran ~1 MB
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15000);
}

export function triggerServerStandaloneDownload(
  data: AppDataState,
  options?: { includeSubmissions?: boolean }
): boolean {
  if (typeof window === "undefined" || window.location.protocol === "file:") {
    return false;
  }
  const includeSubmissions = Boolean(options?.includeSubmissions);
  const payload = {
    snapshot: createExportSnapshot(data, includeSubmissions),
    firebasePref: loadFirebasePreference(),
    pageTitle: `${data.settings.judulAplikasi} — ${data.settings.namaSekolah}`,
    versionStamp: `cbt-${Date.now()}`,
  };

  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/standalone-html/download";
  form.style.display = "none";

  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "payload";
  input.value = JSON.stringify(payload);
  form.appendChild(input);

  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
  return true;
}

export async function downloadStandaloneIndexHtml(
  data: AppDataState,
  options?: { includeSubmissions?: boolean }
): Promise<{ ok: true; sizeKb: number; html: string } | { ok: false; error: string }> {
  const built = await buildStandaloneHtmlContent(data, options);
  if (!built.ok) {
    return built;
  }

  triggerBlobHtmlDownload(built.html, "index.html");
  return { ok: true, sizeKb: built.sizeKb, html: built.html };
}
