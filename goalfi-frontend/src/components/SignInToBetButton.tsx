import { SignInModal, SignInModalTrigger } from "@coinbase/cdp-react/components/SignInModal";
import { UserCircle } from "lucide-react";

/**
 * The stake drawers' action button for a signed-out visitor. Without it they saw
 * "Insufficient Balance" against a $0.00 they never had, and "Deposit USDC" led to a
 * warning toast with no way to sign in.
 */
export const SignInToBetButton = () => (
  <SignInModal>
    <SignInModalTrigger>
      <button
        type="button"
        className="h-[54px] w-full rounded-[10px] font-oxanium font-bold text-[16px] flex items-center justify-center gap-2.5 transition"
        style={{
          background: "rgba(0,230,118,0.1)",
          border: "1px solid rgba(0,230,118,0.5)",
          color: "#F1F9FF",
          boxShadow: "0 0 6px rgba(0,230,118,0.8), 0 0 10px rgba(0,230,118,0.6)",
        }}
      >
        <UserCircle className="w-5 h-5" />
        Sign in to bet
      </button>
    </SignInModalTrigger>
  </SignInModal>
);
