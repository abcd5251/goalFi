/**
 * In-app browsers (QA #95): the webviews inside Instagram, Facebook, TikTok, Telegram, LINE, and
 * the dapp browsers of MetaMask, Coinbase Wallet and Trust Wallet.
 *
 * GoalFi signs in with an email code and its own embedded smart wallet, so nothing needs a
 * wallet hand-off and connecting, betting and depositing normally work there. Two things do not
 * behave like a real browser, though: a social webview often reloads when the user switches to
 * their mail app for the code, and a wallet browser's own wallet is never the one GoalFi uses.
 * The sign-in screen names both and offers the way out — opening the page in Safari or Chrome.
 */
export type InAppBrowser = {
  /** Display name, e.g. "Instagram" or "MetaMask". */
  name: string;
  /** A wallet's dapp browser: its injected wallet is not the account GoalFi signs in with. */
  wallet: boolean;
};

type InjectedEthereum = {
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
};

type WindowLike = {
  ethereum?: InjectedEthereum;
  Telegram?: { WebApp?: { initData?: string } };
};

const SOCIAL_APPS: Array<[RegExp, string]> = [
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/Telegram/i, "Telegram"],
  [/\bLine\//, "LINE"],
  [/Twitter/i, "X"],
  [/LinkedInApp/i, "LinkedIn"],
  [/Snapchat/i, "Snapchat"],
];

const WALLET_APPS: Array<[RegExp, string]> = [
  [/MetaMaskMobile/i, "MetaMask"],
  [/CoinbaseWallet|CoinbaseBrowser/i, "Coinbase Wallet"],
  [/Trust\/|TrustWallet/i, "Trust Wallet"],
];

export function detectInAppBrowser(userAgent: string, win: WindowLike = {}): InAppBrowser | null {
  for (const [pattern, name] of WALLET_APPS) if (pattern.test(userAgent)) return { name, wallet: true };
  for (const [pattern, name] of SOCIAL_APPS) if (pattern.test(userAgent)) return { name, wallet: false };

  // Wallet browsers do not always mark the user agent; their injected provider does. A desktop
  // browser with an extension injects one too, so only a mobile user agent counts.
  const mobile = /Android|iPhone|iPad|iPod/i.test(userAgent);
  const eth = win.ethereum;
  if (mobile && eth) {
    if (eth.isCoinbaseWallet) return { name: "Coinbase Wallet", wallet: true };
    if (eth.isTrust || eth.isTrustWallet) return { name: "Trust Wallet", wallet: true };
    if (eth.isMetaMask) return { name: "MetaMask", wallet: true };
  }

  if (win.Telegram?.WebApp?.initData) return { name: "Telegram", wallet: false };

  // A generic Android WebView: `; wv)` in the platform token.
  if (/Android.*; wv\)/.test(userAgent)) return { name: "an app", wallet: false };
  return null;
}

export function currentInAppBrowser(): InAppBrowser | null {
  if (typeof navigator === "undefined" || typeof window === "undefined") return null;
  return detectInAppBrowser(navigator.userAgent ?? "", window as unknown as WindowLike);
}

/** Android only: a link that hands the current page to Chrome. iOS offers no equivalent. */
export function chromeIntentUrl(href: string, userAgent: string): string | null {
  if (!/Android/i.test(userAgent)) return null;
  try {
    const url = new URL(href);
    return `intent://${url.host}${url.pathname}${url.search}${url.hash}#Intent;scheme=${url.protocol.replace(":", "")};package=com.android.chrome;end`;
  } catch {
    return null;
  }
}
