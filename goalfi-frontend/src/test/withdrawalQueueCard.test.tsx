import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WithdrawalQueueCard } from "@/components/WithdrawalQueueCard";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("automatic withdrawal release", () => {
  it("transitions from countdown to automatic processing without a claim action", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-23T12:00:00Z"));
    render(<WithdrawalQueueCard amount="0.01" releaseAt="2026-10-23T12:00:02Z" onCancel={vi.fn()} />);
    expect(screen.getByText(/Automatic release in/)).toBeInTheDocument();
    expect(screen.getByText(/No claim needed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel queued withdrawal" })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByText("Releasing to your wallet…")).toBeInTheDocument();
    expect(screen.getByText(/processed automatically/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /claim/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel/i })).not.toBeInTheDocument();
  });

  it("honors backend RELEASING even before the local countdown ends", () => {
    render(<WithdrawalQueueCard amount="0.01" releaseAt="2099-01-01T00:00:00Z" status="RELEASING" onCancel={vi.fn()} />);
    expect(screen.getByText("Releasing to your wallet…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel|claim/i })).not.toBeInTheDocument();
  });
});
