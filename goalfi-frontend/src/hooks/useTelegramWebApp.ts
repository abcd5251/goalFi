import { useEffect } from "react";

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        ready: () => void;
        expand: () => void;
        themeParams: Record<string, string>;
        colorScheme: "light" | "dark";
      };
    };
  }
}

export function useTelegramWebApp() {
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
    }
  }, []);

  const tg = window.Telegram?.WebApp;
  return {
    isTelegram: !!tg,
    colorScheme: tg?.colorScheme || "light",
    themeParams: tg?.themeParams || {},
  };
}
