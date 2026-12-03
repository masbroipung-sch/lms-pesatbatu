import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error("Aplikasi CBT mengalami galat:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen emerald-ambient-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full liquid-glass-strong rounded-3xl p-7 space-y-4 text-center">
            <h1 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
              Terjadi Gangguan Sementara
            </h1>
            <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80 leading-relaxed">
              Aplikasi mengalami kesalahan tak terduga. Data ujian lokal tetap aman tersimpan di browser Anda.
            </p>
            {this.state.message && (
              <pre className="text-[11px] text-left font-mono bg-emerald-950/10 dark:bg-black/30 rounded-2xl p-3 overflow-x-auto text-emerald-900 dark:text-emerald-200 max-h-32">
                {this.state.message}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
