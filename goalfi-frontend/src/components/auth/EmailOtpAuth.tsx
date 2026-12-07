import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  APIError,
  useIsInitialized,
  useIsSignedIn,
  useSignInWithEmail,
  useVerifyEmailOTP,
} from "@coinbase/cdp-hooks";
import { ChevronLeft } from "lucide-react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { chromeIntentUrl, currentInAppBrowser, type InAppBrowser } from "@/lib/inAppBrowser";

type EmailOtpAuthProps = {
  onCancel: () => void;
  onSuccess: () => void;
};

const RESEND_SECONDS = 50;
// Backoff delays between OTP request retries. Mobile networks (waking a radio
// after idle, switching Wi-Fi/cellular) can drop or stall the first request
// for longer than a single short retry covers.
const NETWORK_RETRY_DELAYS_MS = [400, 1200];

function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// The CDP SDK reports any request that never got an HTTP response (dropped
// connection, timeout, DNS failure) as an APIError with statusCode 0,
// regardless of the underlying message text - so check that instead of
// pattern-matching error.message.
function isNetworkLayerError(error: unknown) {
  return error instanceof APIError && error.statusCode === 0;
}

// Reuses the same idempotency key across retries so a request that actually
// reached CDP can't send a second OTP.
async function withNetworkRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!isNetworkLayerError(error) || attempt >= NETWORK_RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => window.setTimeout(resolve, NETWORK_RETRY_DELAYS_MS[attempt]));
    }
  }
}

/**
 * A social app's webview often reloads the page when the user switches to their mail app for
 * the code, which used to drop them back on the email step with a code they could no longer
 * use. The pending step is kept for the life of the tab, for as long as a code stays useful.
 */
const PENDING_KEY = "goalfi.signin.pending";
const PENDING_TTL_MS = 10 * 60 * 1000;

type PendingSignIn = { email: string; flowId: string; at: number };

function readPending(): PendingSignIn | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as PendingSignIn;
    if (!value?.flowId || !value.email || Date.now() - value.at > PENDING_TTL_MS) return null;
    return value;
  } catch {
    return null;
  }
}

function writePending(value: PendingSignIn | null) {
  try {
    if (value) window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(value));
    else window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage blocked (private mode, some webviews): the flow still works, it just won't survive a reload.
  }
}

export function InAppBrowserNotice({ browser }: { browser: InAppBrowser }) {
  const [copied, setCopied] = useState(false);
  const href = typeof window === "undefined" ? "" : window.location.href;
  const intent = typeof navigator === "undefined" ? null : chromeIntentUrl(href, navigator.userAgent ?? "");
  const where = browser.name === "an app" ? "an in-app browser" : `${browser.name}'s in-app browser`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="note"
      className="mx-auto mt-4 w-full max-w-[390px] rounded-[8px] border border-[rgba(255,149,0,0.35)] bg-[rgba(255,149,0,0.08)] px-4 py-3 text-[12px] leading-[18px] text-[#FFB547]"
    >
      <p className="font-semibold">You're in {where}.</p>
      <p className="mt-1 text-[#F1F9FF]/80">
        {browser.wallet
          ? `GoalFi signs you in with your email and its own wallet, so your ${browser.name} wallet won't be connected. If signing in or confirming a bet or deposit fails here, open GoalFi in Safari or Chrome.`
          : "If the code screen resets or a bet or deposit won't confirm, open GoalFi in Safari or Chrome."}
      </p>
      <div className="mt-2 flex gap-3">
        {intent && (
          <a href={intent} className="font-semibold text-[#D4FF00] underline">
            Open in Chrome
          </a>
        )}
        <button type="button" onClick={() => void copy()} className="font-semibold text-[#D4FF00] underline">
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}

function GoalFiMark() {
  return (
    <div className="flex flex-col items-center" aria-label="GoalFi">
      <svg viewBox="0 0 72 52" className="h-[52px] w-[73px]" aria-hidden="true">
        <path
          d="M35.5 17.26h-8.59c-2.45 0-4.85.01-7.03 1.36-1.75 1.08-2.8 2.73-3.29 4.83-.13.55-.19 1.11-.17 1.68h7.23l-2.58 6.21c-.36.84-.7 1.7-1 2.51-3.9-.5-6.88-2.17-8.97-5.02-1.78-2.43-2.55-5.17-2.31-8.21.28-3.57 1.64-6.69 4.09-9.36 2.9-3.16 6.53-4.87 10.91-5.13 4.74-.28 9.48-.03 14.22-.11 2.91-.05 4.75-1.46 5.85-4.29.2-.52.36-1.05.49-1.63H24.03C17.13.13 11.35 2.22 6.69 6.36 1.97 10.56-.2 15.75.07 22.93c.22 5.83 2.83 10.75 7.72 14.36 3.36 2.48 7.17 3.73 11.42 3.89 1.76.07 3.52-.03 5.28-.04.42 0 .64-.17.81-.56l10.2-23.32Z"
          fill="#00E676"
        />
        <path
          d="M47.2 26.02c4.29.04 9.58.04 13.8.08.75.01.83.15.6.87-.51 1.58-1.07 3.01-1.8 3.86-1.02 1.18-2.36 2.11-4.03 2.8-1.15.47-2.42.39-3.69.4l-7.84.06c-.21 0-.37.06-.46.25l-4.38 10.04c-2.47 5.67-10.28 5.67-10.28 5.67s-.51-.14-.43-.48c.09-.42.25-.83.41-1.24L45.23 9.55c.11-.27.24-.35.51-.35l24.65-.03c-.18 1.18-.52 2.68-1.17 4.26-.56 1.18-1.42 2.14-2.5 2.9-1.02.72-2.19.96-3.4.96l-12.29-.03c-.2 0-.3.05-.38.25l-3.45 8.51Z"
          fill="#00E676"
        />
      </svg>
      <span className="font-oxanium text-[22px] font-semibold leading-[26px] text-[#00E676]">GoalFi</span>
    </div>
  );
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!name || !domain) return email;
  return `${name.slice(0, 1)}*@${domain}`;
}

export default function EmailOtpAuth({ onCancel, onSuccess }: EmailOtpAuthProps) {
  const { isInitialized } = useIsInitialized();
  const { isSignedIn } = useIsSignedIn();
  const { signInWithEmail } = useSignInWithEmail();
  const { verifyEmailOTP } = useVerifyEmailOTP();
  const [pending] = useState(readPending);
  const [inAppBrowser] = useState(currentInAppBrowser);
  const [email, setEmail] = useState(pending?.email ?? "");
  const [otp, setOtp] = useState("");
  const [flowId, setFlowIdState] = useState<string | null>(pending?.flowId ?? null);
  const setFlowId = (next: string | null) => {
    setFlowIdState(next);
    writePending(next ? { email: email.trim(), flowId: next, at: Date.now() } : null);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(RESEND_SECONDS);

  const emailIsValid = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);
  const isOtpStep = flowId !== null;

  useEffect(() => {
    if (!isSignedIn) return;
    writePending(null);
    onSuccess();
  }, [isSignedIn, onSuccess]);

  useEffect(() => {
    if (!isOtpStep || resendIn <= 0) return;
    const timer = window.setInterval(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [isOtpStep, resendIn]);

  const sendCode = async () => {
    if (!isInitialized || isSignedIn || !emailIsValid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const emailAddress = email.trim();
      const idempotencyKey = createIdempotencyKey();
      const result = await withNetworkRetry(() =>
        signInWithEmail({ email: emailAddress, idempotencyKey }),
      );

      setFlowId(result.flowId);
      setOtp("");
      setResendIn(RESEND_SECONDS);
    } catch (sendError) {
      setError(
        isNetworkLayerError(sendError)
          ? "Connection issue. Check your network and try again."
          : getErrorMessage(sendError, "We couldn't send the code. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    if (!flowId || otp.length !== 6 || busy || isSignedIn) return;
    setBusy(true);
    setError(null);
    try {
      await verifyEmailOTP({ flowId, otp });
      writePending(null);
      onSuccess();
    } catch {
      setError("That code doesn't match. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (resendIn > 0 || busy || isSignedIn) return;
    setBusy(true);
    setError(null);
    try {
      const result = await withNetworkRetry(() =>
        signInWithEmail({
          email: email.trim(),
          idempotencyKey: createIdempotencyKey(),
        }),
      );
      setFlowId(result.flowId);
      setOtp("");
      setResendIn(RESEND_SECONDS);
    } catch (sendError) {
      setError(
        isNetworkLayerError(sendError)
          ? "Connection issue. Check your network and try again."
          : getErrorMessage(sendError, "We couldn't resend the code. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    if (isOtpStep) {
      setFlowId(null);
      setOtp("");
      setError(null);
      return;
    }
    onCancel();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void (isOtpStep ? verifyCode() : sendCode());
  };

  const otpComplete = otp.length === 6;
  const canContinue = isOtpStep ? otpComplete : emailIsValid;

  return (
    <main className="min-h-[calc(100dvh-70px-env(safe-area-inset-bottom,0px))] bg-[radial-gradient(ellipse_120%_38%_at_50%_0%,#13283f_0%,#0d1c2c_48%,#071019_100%)] pb-10 font-oxanium text-[#F1F9FF]">
      <header className="relative flex h-12 items-center border-b border-white/[0.07] px-4">
        <button
          type="button"
          onClick={goBack}
          className="absolute left-4 flex items-center gap-1 text-[14px] font-semibold leading-[22px] text-[#9FBAD4]"
          aria-label={isOtpStep ? "Back to email" : "Back to account"}
        >
          <ChevronLeft className="size-[18px]" />
          Back
        </button>
        <h1 className="mx-auto text-[16px] font-semibold leading-6">Welcome</h1>
      </header>

      {inAppBrowser && (
        <div className="px-[30px]">
          <InAppBrowserNotice browser={inAppBrowser} />
        </div>
      )}

      <form onSubmit={submit} className="mx-auto flex w-full max-w-[390px] flex-col items-center px-[30px]">
        <div className={isOtpStep ? "mt-[94px]" : "mt-[75px]"}>
          <GoalFiMark />
        </div>

        {!isOtpStep ? (
          <>
            <div className="mt-12 text-center">
              {!emailIsValid && (
                <p className="text-[14px] font-semibold leading-[22px] text-[#77FF65]">The match won't wait.</p>
              )}
              <p className="bg-gradient-to-r from-[#6DFF70] to-[#D4FF00] bg-clip-text text-[24px] font-medium leading-9 text-transparent">
                Sign in to play{emailIsValid ? "!" : ""}
              </p>
            </div>

            <label className="mt-[69px] w-full text-[14px] leading-[22px] text-[#9FBAD4]">
              Email address
              <input
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
                autoComplete="email"
                autoFocus
                disabled={busy || isSignedIn}
                className={`mt-1 h-12 w-full rounded-lg border bg-white/[0.07] px-3 text-[16px] text-[#F1F9FF] outline-none transition disabled:opacity-60 ${
                  emailIsValid ? "border-[#00E676] bg-[#00E676]/[0.05]" : "border-white/20 focus:border-[#00E676]"
                }`}
              />
            </label>

            <button
              type="submit"
              disabled={!canContinue || busy || !isInitialized || isSignedIn}
              className="mt-[37px] h-[54px] w-full rounded-[10px] bg-[#00E676] text-[16px] font-bold text-[#071019] transition active:scale-[0.99] disabled:bg-[#5B616E] disabled:text-[#071019]"
            >
              {busy ? "Sending…" : "Continue"}
            </button>
            {error && <p className="mt-2 text-center text-[12px] text-[#EA1955]">{error}</p>}
            <button
              type="button"
              onClick={onCancel}
              className="mt-6 text-[16px] leading-6 text-[#9FBAD4] underline underline-offset-2"
            >
              Maybe Later
            </button>
          </>
        ) : (
          <>
            <p className="mt-[50px] max-w-[250px] text-center text-[14px] font-semibold leading-[22px] text-[#9FBAD4]">
              Enter the 6-digit code we sent to<br />{maskEmail(email)}
            </p>

            <InputOTP
              maxLength={6}
              pattern={REGEXP_ONLY_DIGITS}
              value={otp}
              onChange={(value) => {
                setOtp(value);
                setError(null);
              }}
              disabled={busy || isSignedIn}
              autoFocus
              containerClassName="mt-[59px] w-full"
            >
              <InputOTPGroup className="grid w-full grid-cols-6 gap-2">
                {Array.from({ length: 6 }, (_, index) => (
                  <InputOTPSlot
                    key={index}
                    index={index}
                    className={`h-12 w-full rounded-lg border bg-white/[0.07] font-oxanium text-[18px] text-[#00E676] ring-0 first:rounded-lg first:border last:rounded-lg ${
                      error ? "border-[#EA1955] text-[#EA1955]" : otp[index] ? "border-[#00E676]" : "border-white/20"
                    }`}
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>

            <button
              type="submit"
              disabled={!otpComplete || busy || isSignedIn}
              className="mt-[37px] h-[54px] w-full rounded-[10px] bg-[#00E676] text-[16px] font-bold text-[#071019] transition active:scale-[0.99] disabled:bg-[#5B616E]"
            >
              {busy ? "Verifying…" : "Continue"}
            </button>

            {error && <p className="mt-[30px] text-center text-[12px] leading-[18px] text-[#EA1955]">{error}</p>}
            <button
              type="button"
              onClick={() => void resendCode()}
              disabled={resendIn > 0 || busy}
              className={`${error ? "mt-[30px]" : "mt-[30px]"} text-[16px] leading-6 underline underline-offset-2 disabled:text-[#9FBAD4] enabled:text-[#00E676]`}
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend Code"}
            </button>
          </>
        )}
      </form>
    </main>
  );
}
