import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string | number;
  onResetToHome?: () => void;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'خطای غیرمنتظره در نمایش این بخش رخ داد.';
    return { hasError: true, errorMessage: message };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[NasimPayroll ErrorBoundary]', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleGoHome = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onResetToHome?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        className="min-h-[320px] flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-rose-200 dark:border-rose-900/60"
      >
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800/70 shadow-sm p-6 space-y-4 text-right">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {this.props.title || 'بروز خطای غیرمنتظره در نمایش صفحه'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                داده‌های پایگاه داده شما در حافظه محلی امن و محفوظ هستند. می‌توانید این بخش را مجدداً
                تلاش کنید یا به صفحه اصلی بازگردید.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div
              dir="ltr"
              className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 rounded-xl p-3 break-words"
            >
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#1E4F8A] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تلاش مجدد</span>
            </button>

            {this.props.onResetToHome && (
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>بازگشت به صفحه اصلی</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer transition-colors"
            >
              <span>بارگذاری مجدد برنامه</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
