import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import * as Sentry from "@sentry/react";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Friendly title shown in the fallback card. */
  fallbackTitle?: string;
  /** Secondary line below the title. */
  fallbackHint?: string;
  /**
   * Whenever any of these values changes, the boundary automatically clears
   * its error state and retries the render (useful when switching tabs).
   */
  resetKeys?: unknown[];
  /** Optional callback invoked when the user taps "Try again". */
  onReset?: () => void;
  /** Render a more compact fallback (used inside small cards). */
  compact?: boolean;
}

interface ErrorBoundaryState {
  error: Error | null;
  showDetails: boolean;
}

/**
 * Catches render-time exceptions thrown by children (e.g. backend returning
 * unexpected shapes) and renders a friendly fallback instead of letting the
 * whole app unmount. Work-in-progress backends can crash individual tabs
 * without taking the rest of the app down.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, showDetails: false };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary] caught render error:", error, info.componentStack);
    /*
     * React considers an error a boundary catches to be handled, so it never
     * reaches `window.onerror` and Sentry's global handlers never see it. Every
     * tab render is wrapped in one of these boundaries, which would make the
     * app's most common crash invisible — report it explicitly.
     */
    Sentry.captureException(error, {
      captureContext: {
        contexts: { react: { componentStack: info.componentStack } },
      },
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (!this.state.error) return;
    const prev = prevProps.resetKeys ?? [];
    const next = this.props.resetKeys ?? [];
    const changed =
      prev.length !== next.length || prev.some((v, i) => !Object.is(v, next[i]));
    if (changed) {
      this.reset();
    }
  }

  reset = () => {
    this.setState({ error: null, showDetails: false });
    this.props.onReset?.();
  };

  toggleDetails = () => {
    this.setState((s) => ({ showDetails: !s.showDetails }));
  };

  render() {
    if (!this.state.error) return this.props.children;

    const {
      fallbackTitle = "We couldn't load this view",
      fallbackHint = "This part of the backend is still work-in-progress. You can keep using the other tabs.",
      compact,
    } = this.props;

    const message = this.state.error.message || String(this.state.error);
    const technicalDetails = this.state.error.stack || message;

    return (
      <div
        className={`mx-4 my-4 rounded-2xl border border-goalfi-warning-red/30 ${
          compact ? "p-3" : "p-5"
        }`}
        style={{ background: "rgba(239,68,68,0.06)" }}
        role="alert"
      >
        <div className="flex items-start gap-3">
          <div
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full"
            style={{ background: "rgba(239,68,68,0.12)" }}
          >
            <AlertTriangle className="h-4 w-4 text-goalfi-warning-red" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground">{fallbackTitle}</p>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              {fallbackHint}
            </p>
            <p className="mt-2 break-words rounded-lg bg-goalfi-card-red px-2.5 py-2 font-mono text-[11px] leading-relaxed text-foreground/80">
              Error: {message}
            </p>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={this.reset}
                className="inline-flex items-center gap-1.5 rounded-xl bg-goalfi-neon-green px-3 py-2 text-xs font-bold text-black transition hover:brightness-110"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
              <button
                onClick={this.toggleDetails}
                className="text-[11px] font-semibold text-muted-foreground underline-offset-2 hover:underline"
              >
                {this.state.showDetails ? "Hide stack" : "Show stack"}
              </button>
            </div>

            {this.state.showDetails && (
              <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-goalfi-card-red p-3 text-[11px] leading-relaxed text-foreground/80">
                {technicalDetails}
              </pre>
            )}
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
