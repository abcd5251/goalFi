import { useState } from "react";
import { create } from "zustand";
import { X, Zap, Wallet } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { useAppStore } from "@/store/useAppStore";
import { connectDemoWallet, connectWallet, useSolanaWallet, SOLANA_CLUSTER, type UiWallet } from "@/solana/wallet";

export const useConnectModal = create<{ isOpen: boolean; open: () => void; close: () => void }>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
}));

const SUGGESTED = [
  { name: "Phantom", url: "https://phantom.com/download" },
  { name: "Solflare", url: "https://solflare.com/download" },
];

/** Wallet picker: any Wallet Standard wallet, or the one-tap Demo Wallet. */
const SolanaConnectModal = () => {
  const { isOpen, close } = useConnectModal();
  const wallets = useSolanaWallet((s) => s.wallets);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const showToast = useAppStore((s) => s.showToast);
  useScrollLock(isOpen);
  if (!isOpen) return null;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      close();
      showToast("Wallet connected");
    } catch (e) {
      setError((e as Error).message || "Could not connect");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center" onClick={close}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-md" />
      <div
        className="relative w-full max-w-[430px] overflow-hidden rounded-t-[24px] border-t border-white/10 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
        style={{ background: "linear-gradient(180deg, #0A121D 0%, #060A14 100%)", boxShadow: "0 -10px 40px rgba(0,0,0,0.5)" }}
      >
        <div className="flex justify-center pt-3 pb-1">
          <div className="h-1.5 w-12 rounded-full bg-white/20" />
        </div>
        <button
          onClick={close}
          aria-label="Close"
          className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 hover:bg-white/10"
        >
          <X className="w-4 h-4 text-[#9FBAD4]" />
        </button>

        <div className="px-6 pt-6 pb-8">
          <h2 className="font-oxanium text-[22px] font-bold text-[#F1F9FF]">Connect to GoalFi</h2>
          <p className="mt-1 font-oxanium text-[13px] text-[#9FBAD4]">
            Bets settle on Solana {SOLANA_CLUSTER === "devnet" ? "devnet" : "localnet"} in USDC.
          </p>

          <button
            type="button"
            disabled={!!busy}
            onClick={() => run("demo", connectDemoWallet)}
            className="mt-5 flex w-full items-center gap-3 rounded-[14px] px-4 py-4 text-left transition active:scale-[0.99]"
            style={{ background: "rgba(0,230,118,0.1)", border: "1px solid rgba(0,230,118,0.5)", boxShadow: "0 0 10px rgba(0,230,118,0.35)" }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#00E676]/20">
              <Zap className="h-5 w-5 text-[#00E676]" />
            </span>
            <span className="flex-1">
              <span className="block font-oxanium text-[15px] font-bold text-[#F1F9FF]">
                {busy === "demo" ? "Creating…" : "Play instantly (Demo Wallet)"}
              </span>
              <span className="block font-oxanium text-[12px] text-[#9FBAD4]">
                No install. A devnet key stays in this browser; gas is sponsored.
              </span>
            </span>
          </button>

          <div className="mt-5 mb-2 font-oxanium text-[12px] uppercase tracking-wider text-[#9FBAD4]">Solana wallets</div>
          <div className="space-y-2">
            {wallets.map((w: UiWallet) => (
              <button
                key={w.name}
                type="button"
                disabled={!!busy}
                onClick={() => run(w.name, () => connectWallet(w))}
                className="flex w-full items-center gap-3 rounded-[12px] border border-white/10 bg-white/5 px-4 py-3 hover:bg-white/10"
              >
                {w.icon ? <img src={w.icon} alt="" className="h-8 w-8 rounded-lg" /> : <Wallet className="h-8 w-8 text-[#9FBAD4]" />}
                <span className="flex-1 text-left font-oxanium text-[15px] font-semibold text-[#F1F9FF]">{w.name}</span>
                <span className="font-oxanium text-[12px] text-[#9FBAD4]">{busy === w.name ? "Connecting…" : "Detected"}</span>
              </button>
            ))}
            {wallets.length === 0 &&
              SUGGESTED.map((w) => (
                <a
                  key={w.name}
                  href={w.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-3 rounded-[12px] border border-white/10 bg-white/5 px-4 py-3 hover:bg-white/10"
                >
                  <Wallet className="h-8 w-8 text-[#9FBAD4]" />
                  <span className="flex-1 font-oxanium text-[15px] font-semibold text-[#F1F9FF]">{w.name}</span>
                  <span className="font-oxanium text-[12px] text-[#9FBAD4]">Install</span>
                </a>
              ))}
          </div>
          {error && <p className="mt-3 font-oxanium text-[12px] text-[#FF6B6B]">{error}</p>}
        </div>
      </div>
    </div>
  );
};

export default SolanaConnectModal;
