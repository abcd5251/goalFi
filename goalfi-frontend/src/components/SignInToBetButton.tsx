import { UserCircle } from "lucide-react";
import { useConnectModal } from "@/components/auth/SolanaConnectModal";

/**
 * The stake drawers' action button for a visitor with no wallet connected: opens the Solana
 * wallet picker (Wallet Standard wallets or the one-tap Demo Wallet).
 */
export const SignInToBetButton = () => {
  const open = useConnectModal((s) => s.open);
  return (
    <button
      type="button"
      onClick={open}
      className="h-[54px] w-full rounded-[10px] font-oxanium font-bold text-[16px] flex items-center justify-center gap-2.5 transition"
      style={{
        background: "rgba(0,230,118,0.1)",
        border: "1px solid rgba(0,230,118,0.5)",
        color: "#F1F9FF",
        boxShadow: "0 0 6px rgba(0,230,118,0.8), 0 0 10px rgba(0,230,118,0.6)",
      }}
    >
      <UserCircle className="w-5 h-5" />
      Connect wallet to bet
    </button>
  );
};
