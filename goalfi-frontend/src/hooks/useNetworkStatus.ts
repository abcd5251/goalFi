import { useState, useEffect, useRef, useCallback } from "react";

interface NetworkStatus {
  isOnline: boolean;
  wasOffline: boolean;
  checkCount: number;
}

/**
 * Tracks browser online/offline state with reconnect detection.
 *
 * - `isOnline`   — current navigator.onLine value
 * - `wasOffline` — true if the browser *was* offline at any point since mount
 *                  (useful to detect a disconnect→reconnect cycle)
 * - `checkCount` — increments every time the status changes (online→offline
 *                  or offline→online), useful for triggering effects
 */
export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [wasOffline, setWasOffline] = useState(false);
  const [checkCount, setCheckCount] = useState(0);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setCheckCount((c) => c + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
      setWasOffline(true);
      setCheckCount((c) => c + 1);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return { isOnline, wasOffline, checkCount };
}

/**
 * Same as useNetworkStatus but returns a stable callback to check current
 * state imperatively (e.g. inside async functions mid-flight).
 */
export function useNetworkStatusRef() {
  const isOnlineRef = useRef(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => {
      isOnlineRef.current = true;
    };
    const handleOffline = () => {
      isOnlineRef.current = false;
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnlineRef;
}
