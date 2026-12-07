import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EsGoalBalanceCard } from "@/components/goal/EsGoalBalanceCard";

describe("esGOAL balance card cash-out", () => {
  it("offers Claim now on the liquid balance, where cashOutInstant can spend it", () => {
    const onCashOut = vi.fn();
    render(
      <EsGoalBalanceCard balance="1.08" usdValue="$0.10" busy={false} privacyMode={false} onSwap={() => {}} onCashOut={onCashOut} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Claim now" }));
    expect(onCashOut).toHaveBeenCalledTimes(1);
  });

  it("hides Claim now when no handler is given", () => {
    render(<EsGoalBalanceCard balance="1.08" usdValue={null} busy={false} privacyMode={false} onSwap={() => {}} />);
    expect(screen.queryByRole("button", { name: "Claim now" })).not.toBeInTheDocument();
  });
});
