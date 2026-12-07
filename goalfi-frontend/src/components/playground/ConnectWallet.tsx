import { Suspense, lazy } from "react";
import { Button } from "@/components/ui/button";

const LazyAuthButton = lazy(() =>
  import("@coinbase/cdp-react").then((mod) => ({ default: mod.AuthButton }))
);

function AuthButtonFallback() {
  return (
    <Button disabled className="w-[160px] animate-pulse relative">
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full animate-[shimmer_1.5s_infinite]" />
      <span className="opacity-0">Loading...</span>
    </Button>
  );
}

export function ConnectWallet() {
  return (
    <Suspense fallback={<AuthButtonFallback />}>
      <LazyAuthButton />
    </Suspense>
  );
}
