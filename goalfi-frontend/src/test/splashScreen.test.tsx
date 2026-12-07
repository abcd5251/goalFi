import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SplashScreen from "@/components/SplashScreen";

describe("SplashScreen", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows the brand and tagline, then fades out and unmounts", () => {
    render(<SplashScreen />);
    const splash = screen.getByRole("status", { name: "GoalFi" });
    expect(screen.getByText("Predict for Glory, Invest for Profit.")).toBeTruthy();
    expect(splash.style.opacity).toBe("1");

    act(() => void vi.advanceTimersByTime(1600));
    expect(splash.style.opacity).toBe("0");

    act(() => void vi.advanceTimersByTime(350));
    expect(screen.queryByRole("status", { name: "GoalFi" })).toBeNull();
  });
});
