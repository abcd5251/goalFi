import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { chromeIntentUrl, detectInAppBrowser } from "@/lib/inAppBrowser";

/**
 * QA #95: in wallet browsers and social webviews, connecting and signing either work or the app
 * says clearly to open GoalFi in a real browser.
 */
const UA = {
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.40.92",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0]",
  tiktokAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36 musical_ly_2023",
  metamask:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WebView MetaMaskMobile",
  androidWebview:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  desktopChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
};

describe("detectInAppBrowser", () => {
  it.each([
    ["instagramIos", "Instagram", false],
    ["facebookIos", "Facebook", false],
    ["tiktokAndroid", "TikTok", false],
    ["metamask", "MetaMask", true],
    ["androidWebview", "an app", false],
  ] as const)("recognises %s", (key, name, wallet) => {
    expect(detectInAppBrowser(UA[key])).toEqual({ name, wallet });
  });

  it.each(["iphoneSafari", "desktopChrome", "androidChrome"] as const)("leaves %s alone", (key) => {
    expect(detectInAppBrowser(UA[key])).toBeNull();
  });

  it("recognises a wallet browser by its injected provider on mobile only", () => {
    expect(detectInAppBrowser(UA.iphoneSafari, { ethereum: { isCoinbaseWallet: true } })).toEqual({
      name: "Coinbase Wallet",
      wallet: true,
    });
    // A desktop extension injects the same flag; that is a real browser.
    expect(detectInAppBrowser(UA.desktopChrome, { ethereum: { isMetaMask: true } })).toBeNull();
  });

  it("recognises a Telegram Mini App", () => {
    expect(detectInAppBrowser(UA.iphoneSafari, { Telegram: { WebApp: { initData: "query_id=1" } } })?.name).toBe("Telegram");
  });

  it("builds a Chrome intent link on Android only", () => {
    expect(chromeIntentUrl("https://app.goalfi.io/profile?x=1", UA.androidWebview)).toBe(
      "intent://app.goalfi.io/profile?x=1#Intent;scheme=https;package=com.android.chrome;end",
    );
    expect(chromeIntentUrl("https://app.goalfi.io/profile", UA.instagramIos)).toBeNull();
  });
});

vi.mock("@coinbase/cdp-hooks", () => ({
  APIError: class extends Error {},
  useIsInitialized: () => ({ isInitialized: true }),
  useIsSignedIn: () => ({ isSignedIn: false }),
  useSignInWithEmail: () => ({ signInWithEmail: vi.fn() }),
  useVerifyEmailOTP: () => ({ verifyEmailOTP: vi.fn() }),
}));

describe("sign-in screen in an in-app browser", () => {
  const original = navigator.userAgent;
  const setUa = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });

  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => setUa(original));

  it("tells an Instagram user to open GoalFi in Safari or Chrome", async () => {
    setUa(UA.instagramIos);
    const { default: EmailOtpAuth } = await import("@/components/auth/EmailOtpAuth");
    render(<EmailOtpAuth onCancel={() => {}} onSuccess={() => {}} />);
    expect(screen.getByRole("note")).toHaveTextContent("You're in Instagram's in-app browser.");
    expect(screen.getByRole("note")).toHaveTextContent(/open GoalFi in Safari or Chrome/);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("tells a MetaMask user their MetaMask wallet won't be the one connected", async () => {
    setUa(UA.metamask);
    const { default: EmailOtpAuth } = await import("@/components/auth/EmailOtpAuth");
    render(<EmailOtpAuth onCancel={() => {}} onSuccess={() => {}} />);
    expect(screen.getByRole("note")).toHaveTextContent(/your MetaMask wallet won't be connected/);
  });

  it("shows nothing in a normal browser", async () => {
    setUa(UA.iphoneSafari);
    const { default: EmailOtpAuth } = await import("@/components/auth/EmailOtpAuth");
    render(<EmailOtpAuth onCancel={() => {}} onSuccess={() => {}} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("returns to the code step after the webview reloads", async () => {
    // The code input measures itself; jsdom has no ResizeObserver.
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    setUa(UA.instagramIos);
    window.sessionStorage.setItem(
      "goalfi.signin.pending",
      JSON.stringify({ email: "fan@example.com", flowId: "flow-1", at: Date.now() }),
    );
    const { default: EmailOtpAuth } = await import("@/components/auth/EmailOtpAuth");
    render(<EmailOtpAuth onCancel={() => {}} onSuccess={() => {}} />);
    expect(screen.getByRole("button", { name: "Back to email" })).toBeInTheDocument();
  });
});
