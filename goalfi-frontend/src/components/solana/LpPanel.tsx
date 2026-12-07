import { useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveUser, useFaucet, useVaultLPDeposit, useVaultLPInstantWithdraw, parseUsdcUnits } from "@/hooks/useVaultWrites";
import { useShareBalance, useUsdcBalance, useVaultState } from "@/hooks/useVaultReads";
import { useConnectModal } from "@/components/auth/SolanaConnectModal";
import { SOLANA_CLUSTER } from "@/solana/wallet";
import { formatUsdc, friendlyError, explorerTx } from "@/solana/sdk";

const btn = "h-[46px] w-full rounded-[10px] font-oxanium text-[15px] font-bold transition active:scale-[0.99] disabled:opacity-50";

/** House Pool position + deposit / instant-exit, all signed on-chain. */
export function LpPanel() {
  const { address } = useEffectiveUser();
  const open = useConnectModal((s) => s.open);
  const showToast = useAppStore((s) => s.showToast);
  const { data: v } = useVaultState();
  const { data: usdc } = useUsdcBalance(address);
  const { data: shares } = useShareBalance(address);
  const deposit = useVaultLPDeposit();
  const withdraw = useVaultLPInstantWithdraw();
  const faucet = useFaucet();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("");
  const [lastSig, setLastSig] = useState<string | null>(null);

  let parsed = 0n;
  try {
    parsed = amount ? parseUsdcUnits(amount) : 0n;
  } catch {
    parsed = 0n;
  }
  const nav = v?.nav ?? 1;
  const positionValue = shares != null && v ? (shares * v.lpEquity) / (v.shareSupply || 1n) : 0n;
  const withdrawAssets = v && v.shareSupply > 0n ? (parsed * v.lpEquity) / v.shareSupply : 0n;
  const fee = v ? (withdrawAssets * BigInt(v.exitFeeBps)) / 10_000n : 0n;
  const tooMuchForFree = mode === "withdraw" && v ? withdrawAssets > v.free : false;

  const submit = async () => {
    try {
      const sig = mode === "deposit" ? await deposit.deposit(amount) : await withdraw.withdrawInstant(amount);
      setLastSig(sig || null);
      showToast(mode === "deposit" ? "Deposited into the House Pool" : "Withdrawn from the House Pool");
      setAmount("");
    } catch (e) {
      showToast(friendlyError(e), { variant: "warning" });
    }
  };

  const busy = deposit.isPending || withdraw.isPending;

  return (
    <div className="rounded-[14px] border border-risk-profit/30 bg-risk-surface p-4 shadow-[0_0_0_1px_rgb(var(--risk-profit)/0.08)] lg:p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-oxanium text-[16px] font-bold text-foreground">Provide liquidity</h3>
        <span className="font-oxanium text-[12px] text-muted-foreground">NAV {nav.toFixed(4)}</span>
      </div>
      {!address ? (
        <button className={`${btn} mt-3 bg-risk-profit text-primary-foreground`} onClick={open}>
          Connect wallet to provide liquidity
        </button>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2 font-oxanium">
            <Stat label="gUSDC shares" value={shares != null ? formatUsdc(shares) : "—"} />
            <Stat label="Value (USDC)" value={formatUsdc(positionValue)} />
            <Stat label="Wallet USDC" value={usdc != null ? formatUsdc(usdc) : "—"} />
          </div>

          <button
            className="mt-2 h-9 w-full rounded-[10px] border border-risk-profit/40 bg-risk-profit/10 font-oxanium text-[13px] font-semibold text-risk-profit transition active:scale-[0.99] disabled:opacity-50"
            disabled={faucet.isPending}
            onClick={() =>
              faucet
                .claim()
                .then(() => showToast("+1,000 test USDC"))
                .catch((e) => showToast(friendlyError(e), { variant: "warning" }))
            }
          >
            {faucet.isPending ? "Minting…" : `Get 1,000 test USDC (${SOLANA_CLUSTER} faucet)`}
          </button>

          <div className="mt-3 flex rounded-[10px] bg-white/5 p-1">
            {(["deposit", "withdraw"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 rounded-[8px] py-2 font-oxanium text-[13px] font-semibold capitalize ${mode === m ? "bg-risk-profit text-primary-foreground" : "text-muted-foreground"}`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-white/10 bg-black/30 px-3">
            <input
              inputMode="decimal"
              placeholder={mode === "deposit" ? "USDC amount" : "gUSDC shares"}
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              className="h-[46px] flex-1 bg-transparent font-oxanium text-[16px] text-foreground outline-none"
            />
            <button
              className="font-oxanium text-[12px] font-semibold text-risk-profit"
              onClick={() => setAmount(((mode === "deposit" ? usdc ?? 0n : shares ?? 0n) / 10_000n / 100n).toString())}
            >
              MAX
            </button>
          </div>

          <div className="mt-2 space-y-1 font-oxanium text-[12px] text-muted-foreground">
            {mode === "deposit" ? (
              <Row k="You receive" v={`${formatUsdc((parsed * 1_000_000n) / BigInt(Math.max(1, Math.round(nav * 1_000_000))))} gUSDC`} />
            ) : (
              <>
                <Row k="Redeem value" v={`${formatUsdc(withdrawAssets)} USDC`} />
                <Row k={`Instant-exit fee (${(v?.exitFeeBps ?? 0) / 100}% at ${v?.utilizationPct.toFixed(1) ?? 0}% utilisation)`} v={`−${formatUsdc(fee)} USDC`} />
                <Row k="You receive" v={`${formatUsdc(withdrawAssets - fee)} USDC`} />
                {tooMuchForFree && <p className="text-risk-loss">Exceeds free liquidity ({formatUsdc(v!.free)} USDC). Capital backing open bets stays locked.</p>}
              </>
            )}
          </div>

          <button
            className={`${btn} mt-3 bg-risk-profit text-primary-foreground`}
            disabled={busy || parsed <= 0n || tooMuchForFree}
            onClick={() => void submit()}
          >
            {busy ? "Confirm in wallet…" : mode === "deposit" ? "Deposit USDC" : "Withdraw instantly"}
          </button>
          {lastSig && (
            <a href={explorerTx(lastSig)} target="_blank" rel="noreferrer" className="mt-2 block text-center font-oxanium text-[12px] text-risk-profit">
              View last transaction ↗
            </a>
          )}
        </>
      )}
    </div>
  );
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-[10px] bg-risk-raised px-2 py-2">
    <div className="text-[10px] text-muted-foreground">{label}</div>
    <div className="text-[14px] font-semibold text-foreground">{value}</div>
  </div>
);

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-2">
    <span>{k}</span>
    <span className="text-foreground">{v}</span>
  </div>
);
