import { useAccount, useChainId } from "wagmi";
import { Badge } from "@/components/ui/badge";
import { ConnectWallet } from "./ConnectWallet";

function shortenAddress(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function WalletHeader() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();

  if (!isConnected || !address) {
    return (
      <div className="p-4">
        <h1 className="text-xl font-bold mb-2 text-foreground">GoalFi Playground</h1>
        <p className="text-sm text-muted-foreground mb-4">
          Sign in with your Coinbase embedded wallet to test on-chain features on Base Sepolia.
        </p>
        <ConnectWallet />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between p-4 border-b border-border">
      <div className="flex items-center gap-2">
        <span className="text-sm font-mono text-foreground">{shortenAddress(address)}</span>
        <Badge variant="secondary">
          {chainId === 84532 ? "Base Sepolia" : `Chain ${chainId}`}
        </Badge>
      </div>
      <ConnectWallet />
    </div>
  );
}
