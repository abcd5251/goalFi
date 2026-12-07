interface TxStatusProps {
  hash?: `0x${string}`;
  receipt: { isLoading: boolean; isSuccess: boolean; isError: boolean };
  error: Error | null;
}

const EXPLORER = "https://sepolia.basescan.org/tx";

export function TxStatus({ hash, receipt, error }: TxStatusProps) {
  if (error) {
    return <p className="text-xs text-destructive">Error: {error.message.slice(0, 120)}</p>;
  }
  if (!hash) return null;
  if (receipt.isLoading) {
    return <p className="text-xs text-muted-foreground">⏳ Confirming…</p>;
  }
  if (receipt.isSuccess) {
    return (
      <a
        href={`${EXPLORER}/${hash}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-xs text-primary underline"
      >
        ✅ View on BaseScan
      </a>
    );
  }
  if (receipt.isError) {
    return <p className="text-xs text-destructive">Transaction failed</p>;
  }
  return null;
}
